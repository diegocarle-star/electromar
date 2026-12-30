// Validaciones del navegador y del servidor para Vacaciones (la base vuelve a
// controlar todo, también el saldo). Sin "server-only". Errores: el texto visible.
import { diasEntre, esFechaIso } from "../inasistencias/dias";
import { anioDeVacaciones } from "./calculo";
import { ERRORES_VACACIONES as E } from "./textos";
import { ANIO_MINIMO } from "./tipos";

export const LIMITES_VACACIONES = {
  diasAdelante: 365,
  observacionesMax: 500,
  motivoMin: 3,
  motivoMax: 500,
  ajusteMax: 60,
  diasTrabajadosMax: 366,
  ingresoMinimo: "1950-01-01",
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

export type DatosPedido = { desde: string; hasta: string; observaciones: string | null };
export type DatosAjuste = { anio: number; dias: number; motivo: string };
export type DatosResolucionVacaciones = { estado: "aprobada" | "rechazada"; motivo: string | null };

const error = (texto: string) => ({ ok: false as const, error: texto });
const campos = (datos: unknown): Record<string, unknown> =>
  typeof datos === "object" && datos !== null ? (datos as Record<string, unknown>) : {};
// Recorta los extremos, igual que private.limpiar_texto.
const recortar = (texto: unknown): string => (typeof texto === "string" ? texto.trim() : "");
const largo = (texto: string) => [...texto].length;

export const esAnioValido = (anio: unknown): anio is number => Number.isInteger(anio) && (anio as number) >= ANIO_MINIMO;

export const sonDiasTrabajadosValidos = (dias: unknown): dias is number | null =>
  dias === null || (Number.isInteger(dias) && (dias as number) >= 0 && (dias as number) <= LIMITES_VACACIONES.diasTrabajadosMax);

// `hoy` es la fecha de hoy en Argentina (AAAA-MM-DD). `porOtro`: un
// administrador carga lo ya acordado, desde el 1/10 del período en curso.
export function validarPedido(datos: unknown, hoy: string, opciones: { porOtro: boolean }): Resultado<DatosPedido> {
  const { desde, hasta, observaciones } = campos(datos);
  if (!esFechaIso(desde) || !esFechaIso(hasta)) return error(E.fechas_invalidas);
  const piso = opciones.porOtro ? `${anioDeVacaciones(hoy)}-10-01` : hoy;
  if (hasta < desde || desde < piso || diasEntre(hoy, hasta) > LIMITES_VACACIONES.diasAdelante) return error(E.fechas_invalidas);

  const limpias = recortar(observaciones);
  if (largo(limpias) > LIMITES_VACACIONES.observacionesMax) return error(E.observaciones_largas);
  return { ok: true, datos: { desde, hasta, observaciones: limpias === "" ? null : limpias } };
}

export function validarAjuste(datos: unknown): Resultado<DatosAjuste> {
  const { anio, dias, motivo } = campos(datos);
  if (!Number.isInteger(dias) || dias === 0 || Math.abs(dias as number) > LIMITES_VACACIONES.ajusteMax) {
    return error(E.dias_invalidos);
  }
  if (!esAnioValido(anio)) return error(E.anio_invalido);
  const limpio = recortar(motivo);
  if (largo(limpio) > LIMITES_VACACIONES.motivoMax) return error(E.motivo_largo);
  if (largo(limpio) < LIMITES_VACACIONES.motivoMin) return error(E.motivo_obligatorio);
  return { ok: true, datos: { anio, dias: dias as number, motivo: limpio } };
}

// Hasta un año calendario adelante (como `+ interval '1 year'`: desde un 29/02, el 28/02).
function unAnioDespues(hoy: string): string {
  const anio = Number(hoy.slice(0, 4)) + 1;
  const resto = hoy.slice(4);
  return esFechaIso(`${anio}${resto}`) ? `${anio}${resto}` : `${anio}-02-28`;
}

export function validarIngreso(fecha: unknown, hoy: string): Resultado<string> {
  if (!esFechaIso(fecha) || fecha < LIMITES_VACACIONES.ingresoMinimo || fecha > unAnioDespues(hoy)) return error(E.fecha_invalida);
  return { ok: true, datos: fecha };
}

// Motivo de una decisión o de una cancelación (hasta 500; a veces obligatorio).
export function validarMotivoVacaciones(texto: unknown, obligatorio: boolean): Resultado<string | null> {
  const limpio = recortar(texto);
  if (largo(limpio) > LIMITES_VACACIONES.motivoMax) return error(E.motivo_largo);
  if (obligatorio && limpio === "") return error(E.motivo_obligatorio);
  return { ok: true, datos: limpio === "" ? null : limpio };
}

export function validarResolucion(datos: unknown): Resultado<DatosResolucionVacaciones> {
  const { estado, motivo } = campos(datos);
  if (estado !== "aprobada" && estado !== "rechazada") return error(E.estado_invalido);
  const texto = validarMotivoVacaciones(motivo, false);
  return texto.ok ? { ok: true, datos: { estado, motivo: texto.datos } } : texto;
}
