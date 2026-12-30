// Funciones puras del buscador (pedido de Baltazar, F3), probadas en
// pruebas/buscar. Sin "server-only": las usa también el navegador.
import type { TipoResultado } from "./textos";

export const LARGO_MIN = 2;
export const LARGO_MAX = 80;

// Lo mismo que private.normalizar de la base: minúsculas y sin tildes, letra
// por letra (el largo no cambia, así las posiciones sirven para resaltar).
const DE = "áéíóúüñàèìòùâêîôûäëïö";
const A = "aeiouunaeiouaeiouaeio";
export function normalizar(texto: string): string {
  let r = "";
  for (const letra of texto.toLowerCase()) {
    const i = DE.indexOf(letra);
    r += i >= 0 ? A[i] : letra;
  }
  return r;
}

// Lo que escribió la persona: sin espacios de más. null si no sirve para buscar.
export function normalizarConsulta(q: unknown): string | null {
  if (typeof q !== "string") return null;
  const limpia = q.replace(/\s+/g, " ").trim();
  const largo = [...limpia].length;
  return largo >= LARGO_MIN && largo <= LARGO_MAX ? limpia : null;
}

export type Resultado = {
  tipo: TipoResultado;
  id: number;
  titulo: string;
  extracto: string;
  fecha: string;
  mio: boolean; // la tarea es mía / la consulta es mía
  // Solo en las herramientas: la base devuelve el id y el nombre; el slug y si
  // es un enlace externo se completan en src/lib/buscar.ts (el destino pasa
  // siempre por /ir/<slug>, igual que en el inicio).
  slug?: string;
  externa?: boolean;
};

// Único lugar que arma el enlace de una herramienta (lo usan el inicio y el buscador):
// /ir/<slug> registra el uso y valida el destino antes de redirigir.
export function hrefHerramienta(slug: string): string {
  return `/ir/${slug}`;
}

// A dónde lleva cada resultado. Un admin va a su panel salvo en lo propio
// (sus tareas y sus consultas, que maneja como empleado). Una tarea ajena que
// ve alguien que no es admin es una que asignó él (permiso "Puede asignar tareas").
export function hrefDeResultado(r: Pick<Resultado, "tipo" | "id" | "mio" | "slug">, esAdmin: boolean): string {
  switch (r.tipo) {
    case "herramienta":
      // Sin slug no hay a dónde ir: al inicio, que muestra las herramientas.
      return r.slug ? hrefHerramienta(r.slug) : "/";
    case "tarea":
      if (r.mio) return `/tareas/${r.id}`;
      return esAdmin ? `/admin/tareas/${r.id}` : `/tareas/asignadas/${r.id}`;
    case "consulta":
      return esAdmin && !r.mio ? `/admin/reportes/${r.id}` : `/consultas/${r.id}`;
    case "comunicado":
      return esAdmin ? `/admin/novedades/comunicados/${r.id}` : `/novedades/${r.id}`;
    case "capacitacion":
      return esAdmin ? `/admin/capacitaciones/${r.id}` : `/capacitaciones/${r.id}`;
  }
}

// Partes del texto para pintar con <mark> lo encontrado, sin HTML armado a
// mano (nada de dangerouslySetInnerHTML). Compara sin tildes ni mayúsculas;
// los comodines se toman como letras comunes.
export type Segmento = { texto: string; marca: boolean };

export function resaltar(texto: string, q: string): Segmento[] {
  const buscado = [...normalizar(q.trim())];
  const letras = [...texto]; // letra por letra (un emoji es una sola)
  if (buscado.length === 0 || letras.length < buscado.length) return [{ texto, marca: false }];
  const normal = letras.map((l) => normalizar(l));
  const coincideEn = (i: number) => buscado.every((b, k) => normal[i + k] === b);
  const segmentos: Segmento[] = [];
  let desde = 0;
  let i = 0;
  while (i <= letras.length - buscado.length) {
    if (coincideEn(i)) {
      if (i > desde) segmentos.push({ texto: letras.slice(desde, i).join(""), marca: false });
      segmentos.push({ texto: letras.slice(i, i + buscado.length).join(""), marca: true });
      i += buscado.length;
      desde = i;
    } else {
      i++;
    }
  }
  if (desde < letras.length) segmentos.push({ texto: letras.slice(desde).join(""), marca: false });
  return segmentos;
}

// Agrupa por tipo, en el orden de la pantalla.
export function agrupar(resultados: Resultado[], orden: TipoResultado[]): { tipo: TipoResultado; items: Resultado[] }[] {
  return orden
    .map((tipo) => ({ tipo, items: resultados.filter((r) => r.tipo === tipo) }))
    .filter((g) => g.items.length > 0);
}
