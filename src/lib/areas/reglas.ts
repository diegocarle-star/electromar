// Reglas puras de "Áreas" (02/12), probadas en pruebas/areas.
// Sin "server-only": las usa también el navegador (el aviso de borrar).
import { TEXTOS_AREAS } from "./textos";

export const LARGO_MIN = 2;
export const LARGO_MAX = 60; // igual que el check de public.areas.nombre

export type Area = { id: number; nombre: string };
export type UsoArea = { personas: number; herramientas: string[] };

// Saca los espacios de los bordes y junta los de adentro.
export function limpiarNombre(texto: unknown): string {
  if (typeof texto !== "string") return "";
  return texto.replace(/\s+/g, " ").trim();
}

// Recibe el nombre ya limpio. Cuenta caracteres (como char_length de la base),
// no unidades UTF-16: un emoji es uno solo.
export function validarNombre(nombre: string): string | null {
  const largo = [...nombre].length;
  if (largo < LARGO_MIN) return TEXTOS_AREAS.nombreCorto;
  if (largo > LARGO_MAX) return TEXTOS_AREAS.nombreLargo;
  // En el Inicio, "General" agrupa las herramientas sin área (agruparPorArea):
  // un área con ese nombre se mezclaría con ese grupo o lo duplicaría.
  if (claveNombre(nombre) === "general") return TEXTOS_AREAS.reservado;
  return null;
}

// Para comparar: minúsculas y sin tildes ("Facturación" = "FACTURACION").
export function claveNombre(nombre: string): string {
  return nombre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Otra área con el mismo nombre (sin contar tildes ni mayúsculas). Al renombrar
// se pasa el id propio: cambiar "facturacion" por "Facturación" no es repetir.
export function buscarRepetida(nombre: string, areas: Area[], exceptoId?: number): Area | null {
  const clave = claveNombre(nombre);
  return areas.find((a) => a.id !== exceptoId && claveNombre(a.nombre) === clave) ?? null;
}

// Al guardar una ficha que quedó abierta mientras otro admin borraba un área:
// se guardan solo las áreas que siguen existiendo (si no, el insert entero
// falla y la persona se queda sin ninguna área).
export function soloExistentes(ids: number[], existentes: number[]): number[] {
  return ids.filter((id) => existentes.includes(id));
}

// Cuántas personas tienen el área y qué herramientas pasarían a "General" si se borra.
export function resumenUso(
  areaId: number,
  areasDePersonas: number[][],
  herramientas: { nombre: string; areaId: number | null }[],
): UsoArea {
  return {
    personas: areasDePersonas.filter((areas) => areas.includes(areaId)).length,
    herramientas: herramientas
      .filter((h) => h.areaId === areaId)
      .map((h) => h.nombre)
      .sort((a, b) => a.localeCompare(b, "es")),
  };
}

// Las líneas del aviso de borrar, en orden: personas y después herramientas.
export function textoUso(uso: UsoArea): string[] {
  const lineas: string[] = [];
  if (uso.personas > 0) lineas.push(TEXTOS_AREAS.personas(uso.personas));
  if (uso.herramientas.length > 0) lineas.push(TEXTOS_AREAS.herramientas(uso.herramientas));
  return lineas.length > 0 ? lineas : [TEXTOS_AREAS.nadie];
}
