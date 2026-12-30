// Cumplimiento del día. Funciones puras.
//
// - cumplimientoPct(reales, esperados) = round(100 * reales / esperados)
//   topeado en 100. `esperados = 0` → null ("—"); nunca se recalcula en SQL.
// - estadoDelDia con prioridad:
//     feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada
//     > incompleto > a_tiempo
//   `incompleto` = entró y salió dentro de tolerancia pero
//   minutos_total < minutos_esperados.
// - esTarde(primeraVista, entrada, tolerancia): primera vista (ISO) después de
//   entrada + tolerancia (minutos), en hora de Argentina.
// - salidaAnticipada(ultimaVista, salida, tolerancia): última vista (ISO) antes
//   de salida − tolerancia (minutos), en hora de Argentina.
//   Las tolerancias no reducen los minutos esperados: solo clasifican.

import type { DatosDia, EstadoDia, HorarioDelDia } from "./tipos";
import { minutosDesdeMedianoche, tiempoAMinutos } from "./fechas";
import { UMBRAL_A1_MIN } from "./alertas";

export type { DatosDia, EstadoDia };

// ---------- cumplimientoPct ----------

export function cumplimientoPct(reales: number, esperados: number): number | null {
  if (!Number.isFinite(esperados) || esperados <= 0) return null;
  const realesSeguros = Number.isFinite(reales) && reales > 0 ? reales : 0;
  const pct = (realesSeguros / esperados) * 100;
  return Math.min(100, Math.round(pct));
}

// ---------- esTarde / salidaAnticipada ----------

// Minutos desde medianoche (AR) de `primeraVista`, o null si no hay.
function minutosDeVista(vista: string | Date | null | undefined): number | null {
  if (vista == null || vista === "") return null;
  const instante = vista instanceof Date ? vista : new Date(vista);
  if (Number.isNaN(instante.getTime())) return null;
  return minutosDesdeMedianoche(instante);
}

export function esTarde(primeraVista: string | null, entrada: string, tolerancia: number): boolean {
  const vistaMin = minutosDeVista(primeraVista);
  const entradaMin = tiempoAMinutos(entrada);
  if (vistaMin == null || Number.isNaN(entradaMin)) return false;
  const tol = Number.isFinite(tolerancia) && tolerancia > 0 ? tolerancia : 0;
  return vistaMin > entradaMin + tol;
}

export function salidaAnticipada(ultimaVista: string | null, salida: string, tolerancia: number): boolean {
  const vistaMin = minutosDeVista(ultimaVista);
  const salidaMin = tiempoAMinutos(salida);
  if (vistaMin == null || Number.isNaN(salidaMin)) return false;
  const tol = Number.isFinite(tolerancia) && tolerancia > 0 ? tolerancia : 0;
  return vistaMin < salidaMin - tol;
}

// ---------- estadoDelDia ----------

export function estadoDelDia(datos: DatosDia): EstadoDia {
  const horario = datos.horario;
  const horarioTipo = horario?.tipo ?? null;

  // --- feriado > libre ---
  if (datos.feriado === true || horarioTipo === "feriado") return "feriado";
  if (datos.libre === true || horarioTipo === "libre") return "libre";

  // --- sin_horario ---
  if (horario?.tipo !== "trabaja") return "sin_horario";
  // (horario.tipo === "trabaja"; horario no es null acá)

  const minutosTotal = Number.isFinite(datos.minutos_total) ? datos.minutos_total : 0;
  const minutosEsperados = Number.isFinite(datos.minutos_esperados) ? datos.minutos_esperados : 0;

  // --- ausente ---
  if (minutosTotal <= 0) return "ausente";

  // --- llegada_tarde / salida_anticipada / incompleto / a_tiempo ---
  const trabaja = horario as Extract<DatosDia["horario"], { tipo: "trabaja" }>;
  const toleranciaLlegada = Number.isFinite(trabaja.tolerancia_llegada_min) ? trabaja.tolerancia_llegada_min : 0;
  const toleranciaSalida = Number.isFinite(trabaja.tolerancia_salida_min) ? trabaja.tolerancia_salida_min : 0;

  if (esTarde(datos.primera_vista, trabaja.entrada, toleranciaLlegada)) return "llegada_tarde";
  if (salidaAnticipada(datos.ultima_vista, trabaja.salida, toleranciaSalida)) return "salida_anticipada";
  if (minutosTotal < minutosEsperados) return "incompleto";
  return "a_tiempo";
}

// ---------- estadoDelDiaEnCurso (solo para la fecha de hoy) ----------

export type DatosDiaEnCurso = DatosDia & {
  ahora: Date;
  // Hay una sesión abierta con latido fresco (≤120 s): la persona sigue conectada.
  sesion_viva: boolean;
};

type HorarioTrabaja = Extract<HorarioDelDia, { tipo: "trabaja" }>;

function numeroNoNegativo(valor: number | undefined): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : 0;
}

// ¿Ya pasó la hora de salida (sin tolerancia)? Fecha de hoy, hora de Argentina.
function pasoLaSalida(horario: HorarioTrabaja, ahora: Date): boolean {
  const salidaMin = tiempoAMinutos(horario.salida);
  return Number.isFinite(salidaMin) && minutosDesdeMedianoche(ahora) >= salidaMin;
}

// ¿El día laboral de hoy ya terminó? Pasó la salida y nadie sigue conectado.
export function diaLaboralTerminado(horario: HorarioDelDia | null, ahora: Date, sesionViva: boolean): boolean {
  if (horario?.tipo !== "trabaja") return true;
  return pasoLaSalida(horario, ahora) && !sesionViva;
}

// ¿Ya es hora de dar por ausente a quien no se conectó? Misma regla que la
// alerta A1: entrada + max(15 min, tolerancia de llegada), nunca la suma.
function pasoElUmbralDeAusencia(horario: HorarioTrabaja, ahora: Date): boolean {
  const entradaMin = tiempoAMinutos(horario.entrada);
  if (!Number.isFinite(entradaMin)) return true;
  const umbral = Math.max(UMBRAL_A1_MIN, numeroNoNegativo(horario.tolerancia_llegada_min));
  return minutosDesdeMedianoche(ahora) >= entradaMin + umbral;
}

// Estado de HOY mientras el día puede seguir cambiando. Feriado, libre y
// sin_horario son los de siempre; el resto no se juzga hasta que termine la
// jornada: antes de eso solo se puede decir llegada_tarde, ausente (pasado el
// umbral de A1) o en_curso.
export function estadoDelDiaEnCurso(datos: DatosDiaEnCurso): EstadoDia {
  const horario = datos.horario;
  if (datos.feriado === true || horario?.tipo === "feriado") return "feriado";
  if (datos.libre === true || horario?.tipo === "libre") return "libre";
  if (horario?.tipo !== "trabaja") return "sin_horario";

  if (diaLaboralTerminado(horario, datos.ahora, datos.sesion_viva)) return estadoDelDia(datos);

  const minutosTotal = Number.isFinite(datos.minutos_total) ? datos.minutos_total : 0;
  if (minutosTotal <= 0) {
    if (datos.sesion_viva) return "en_curso";
    return pasoElUmbralDeAusencia(horario, datos.ahora) ? "ausente" : "en_curso";
  }

  if (esTarde(datos.primera_vista, horario.entrada, numeroNoNegativo(horario.tolerancia_llegada_min))) return "llegada_tarde";

  // Con sesión viva después de la salida: cumplió los minutos o sigue en curso.
  if (pasoLaSalida(horario, datos.ahora)) {
    const esperados = Number.isFinite(datos.minutos_esperados) ? datos.minutos_esperados : 0;
    return minutosTotal >= esperados ? "a_tiempo" : "en_curso";
  }
  return "en_curso";
}
