// Validaciones de los formularios de Tareas: los mismos límites que la base
// (que igual vuelve a controlar todo). Funciones puras, probadas en
// pruebas/tareas. Sin "server-only": las usan también los formularios.
import { esFutura, esHoraLocal } from "./tiempo";
import { EMPRESAS, type Empresa } from "./textos";

// Cantidad de caracteres como los cuenta la base (char_length).
export const largo = (texto: string) => [...texto].length;
// Saca espacios, tabulaciones y saltos de línea de las puntas (como la base).
export const limpiar = (texto: string) => texto.replace(/^\s+|\s+$/g, "");

export const LIMITES = {
  tituloMin: 3,
  tituloMax: 120,
  descripcionMax: 1000,
  motivoMax: 500,
  personasMax: 50,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

export type DatosNuevaTarea = {
  titulo: string;
  descripcion: string | null;
  asignados: string[];
  vence: string;
  empresa: Empresa | null; // null = Sin asignar
};

// La empresa elegida: un código de la lista, o vacío / null = Sin asignar.
// Devuelve el código (o null) o "invalida".
export function validarEmpresa(empresa: unknown): Empresa | null | "invalida" {
  if (empresa === null || empresa === undefined || empresa === "") return null;
  return typeof empresa === "string" && (EMPRESAS as readonly string[]).includes(empresa) ? (empresa as Empresa) : "invalida";
}

export function validarNuevaTarea(
  d: { titulo: unknown; descripcion: unknown; asignados: unknown; vence: unknown; empresa?: unknown },
  ahora: Date,
): Resultado<DatosNuevaTarea> {
  if (
    typeof d.titulo !== "string" ||
    typeof d.descripcion !== "string" ||
    typeof d.vence !== "string" ||
    !Array.isArray(d.asignados) ||
    !d.asignados.every((a) => typeof a === "string")
  ) {
    return { ok: false, error: "Faltan datos. Recargá la página." };
  }
  const titulo = limpiar(d.titulo);
  if (/[\r\n]/.test(titulo)) return { ok: false, error: "El título va en una sola línea." };
  if (largo(titulo) < LIMITES.tituloMin) return { ok: false, error: "El título es muy corto (mínimo 3 caracteres)." };
  if (largo(titulo) > LIMITES.tituloMax) return { ok: false, error: "El título es muy largo (máximo 120 caracteres)." };

  const descripcion = limpiar(d.descripcion);
  if (largo(descripcion) > LIMITES.descripcionMax) {
    return { ok: false, error: "La descripción es muy larga (máximo 1000 caracteres)." };
  }

  const asignados = d.asignados as string[];
  if (asignados.length === 0) return { ok: false, error: "Elegí al menos una persona." };
  if (asignados.length > LIMITES.personasMax) return { ok: false, error: "Son demasiadas personas (máximo 50)." };
  if (!asignados.every((a) => UUID.test(a)) || new Set(asignados).size !== asignados.length) {
    return { ok: false, error: "Faltan datos. Recargá la página." };
  }

  const plazo = validarPlazo(d.vence, ahora);
  if (plazo) return { ok: false, error: plazo };

  const empresa = validarEmpresa(d.empresa);
  if (empresa === "invalida") return { ok: false, error: "Elegí una de las empresas de la lista." };

  return {
    ok: true,
    datos: { titulo, descripcion: descripcion === "" ? null : descripcion, asignados, vence: d.vence, empresa },
  };
}

// La fecha y hora límite (hora de Argentina, "AAAA-MM-DDTHH:MM"). Devuelve el
// error o null si está bien.
export function validarPlazo(vence: unknown, ahora: Date): string | null {
  if (typeof vence !== "string" || !esHoraLocal(vence)) return "Elegí la fecha y la hora límite.";
  if (!esFutura(vence, ahora)) return "La fecha límite tiene que ser más adelante que ahora.";
  return null;
}

// Motivo de un bloqueo o de una anulación. Devuelve el error o null.
export function validarMotivo(motivo: unknown): string | null {
  if (typeof motivo !== "string") return "Contá el motivo.";
  const m = limpiar(motivo);
  if (largo(m) === 0) return "Contá el motivo.";
  if (largo(m) > LIMITES.motivoMax) return "El motivo es muy largo (máximo 500 caracteres).";
  return null;
}

// El código que la base puso en el mensaje de error, si es uno conocido.
export function codigoDeError(mensaje: string, conocidos: readonly string[]): string | null {
  return conocidos.find((c) => mensaje.includes(c)) ?? null;
}
