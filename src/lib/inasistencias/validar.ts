// Validaciones del navegador y del servidor para Inasistencias (la base
// vuelve a controlar todo). Sin "server-only". Errores: el texto visible.
import { diasEntre, esFechaIso } from "./dias";
import { ERRORES_INASISTENCIAS as E } from "./textos";
import { MOTIVOS, type Motivo } from "./tipos";

export const LIMITES_INASISTENCIAS = {
  diasAtras: 30,
  diasAdelante: 365,
  diasPorAviso: 60,
  comentarioMax: 500,
  comentarioOtroMin: 3,
  motivoMax: 500,
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

export type DatosAviso = { desde: string; hasta: string; motivo: Motivo; comentario: string | null };

// Junta espacios y recorta; el texto en blanco queda vacío.
export const limpiarTexto = (texto: unknown): string => (typeof texto === "string" ? texto.replace(/\s+/g, " ").trim() : "");

const esMotivo = (m: unknown): m is Motivo => typeof m === "string" && (MOTIVOS as readonly string[]).includes(m);

// `hoy` es la fecha de hoy en Argentina (AAAA-MM-DD): el tiempo nunca se lee acá.
export function validarAviso(
  entrada: { desde: unknown; hasta: unknown; motivo: unknown; comentario?: unknown },
  hoy: string,
): Resultado<DatosAviso> {
  const { desde, hasta, motivo } = entrada;
  if (!esFechaIso(desde) || !esFechaIso(hasta)) return { ok: false, error: E.fechas_invalidas };
  const largo = diasEntre(desde, hasta);
  const atras = diasEntre(desde, hoy);
  const adelante = diasEntre(hoy, hasta);
  if (
    largo < 0 ||
    largo > LIMITES_INASISTENCIAS.diasPorAviso - 1 ||
    atras > LIMITES_INASISTENCIAS.diasAtras ||
    adelante > LIMITES_INASISTENCIAS.diasAdelante
  ) {
    return { ok: false, error: E.fechas_invalidas };
  }
  if (!esMotivo(motivo)) return { ok: false, error: E.motivo_invalido };

  const comentario = limpiarTexto(entrada.comentario);
  if ([...comentario].length > LIMITES_INASISTENCIAS.comentarioMax) return { ok: false, error: E.comentario_largo };
  if (motivo === "otro" && [...comentario].length < LIMITES_INASISTENCIAS.comentarioOtroMin) {
    return { ok: false, error: E.comentario_obligatorio };
  }
  return { ok: true, datos: { desde, hasta, motivo, comentario: comentario === "" ? null : comentario } };
}

// Motivo de una decisión o de una cancelación (hasta 500; a veces obligatorio).
export function validarMotivo(texto: unknown, obligatorio: boolean): Resultado<string | null> {
  const limpio = limpiarTexto(texto);
  if ([...limpio].length > LIMITES_INASISTENCIAS.motivoMax) return { ok: false, error: E.motivo_largo };
  if (obligatorio && limpio === "") return { ok: false, error: E.motivo_obligatorio };
  return { ok: true, datos: limpio === "" ? null : limpio };
}

export type DatosResolucion = { estado: "justificada" | "no_justificada"; motivo: string | null };

// "No justificada" y cambiar una decisión ya tomada exigen motivo (esCambio).
export function validarResolucion(entrada: { estado: unknown; motivo: unknown; esCambio?: boolean }): Resultado<DatosResolucion> {
  const { estado } = entrada;
  if (estado !== "justificada" && estado !== "no_justificada") return { ok: false, error: E.estado_invalido };
  const motivo = validarMotivo(entrada.motivo, estado === "no_justificada" || entrada.esCambio === true);
  return motivo.ok ? { ok: true, datos: { estado, motivo: motivo.datos } } : motivo;
}
