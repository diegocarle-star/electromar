// Estado en vivo. Función pura. Recibe la sesión cruda más reciente (o null),
// `ahora`, y el horario efectivo de hoy (resolverHorarioFecha(..., hoyEnZona(ahora))).
//
// Estados (spec docs/SPEC_PRESENCIA.md §6):
//   conectado    latido ≤120 s (en horario con tolerancias), aunque tenga el
//                portal minimizado o en otra pestaña: no hay estado "inactivo"
//                porque sin seguir mouse ni teclado no se distingue quien trabaja
//                en otro programa de quien se fue
//   desconectado latido >120 s o sesión cerrada
//   fuera_horario conectado fuera de la ventana con tolerancias de un día de
//                trabajo; o día libre/feriado sin conexión; nunca ausente.
//                Sin horario de trabajo ese día y conectado → conectado
//   sin_horario  sin horario ese día (libre/feriado/sin asignación); nunca ausente
//   ausente      en horario, sin sesión que solape la ventana; no feriado/libre
//
// `ausente` SOLO si en horario (ventana con tolerancias) y sin sesión que
// solape la ventana del día. Sin horario nunca ausente. Feriado/libre no
// llegan como `trabaja`, así no hay ausente.

import type { EstadoVivo, HorarioDelDia, SesionCruda } from "./tipos";
import { hoyEnZona, minutosDesdeMedianoche, msDe, tiempoAMinutos, ZONA, zonedDateTimeToUtc } from "./fechas";
import { finEfectivoSesionMs } from "./cortes";

export type { EstadoVivo };

const HUECO_MAX_SEGUNDOS = 120; // corte de sesión / latido fresco

type HorarioTrabaja = Extract<HorarioDelDia, { tipo: "trabaja" }>;

function numero(valor: number | undefined, defecto = 0): number {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : defecto;
}

// Ventana del día con tolerancias, en minutos desde la medianoche local.
function ventanaConTolerancias(horario: HorarioTrabaja): { inicioMin: number; finMin: number } {
  const entrada = tiempoAMinutos(horario.entrada);
  const salida = tiempoAMinutos(horario.salida);
  return {
    inicioMin: (Number.isFinite(entrada) ? entrada : 0) - numero(horario.tolerancia_llegada_min, 0),
    finMin: (Number.isFinite(salida) ? salida : 0) + numero(horario.tolerancia_salida_min, 0),
  };
}

// ¿El instante `ahora` cae dentro de la ventana con tolerancias?
function enVentanaConTolerancias(ahora: Date, horario: HorarioTrabaja, zona: string = ZONA): boolean {
  const { inicioMin, finMin } = ventanaConTolerancias(horario);
  const ahoraMin = minutosDesdeMedianoche(ahora, zona);
  return inicioMin <= ahoraMin && ahoraMin <= finMin;
}

// ¿La sesión [started_at, ended_at ?? ahora) solapa la ventana del día
// (sin tolerancias)? La ventana es la del día calendario de `ahora`.
function sesionSolapaVentana(sesion: SesionCruda, ahora: Date, horario: HorarioTrabaja, zona: string = ZONA): boolean {
  const fecha = hoyEnZona(ahora, zona);

  // Entrada/salida son time-of-day; se ubican en el día calendario de hoy.
  const inicioVentanaMs = zonedDateTimeToUtc(fecha, horario.entrada, zona);
  const finVentanaMs = zonedDateTimeToUtc(fecha, horario.salida, zona);

  const inicioSesionMs = msDe(sesion.started_at);
  // Una abierta sin latidos terminó en su último latido, no sigue hasta `ahora`.
  const finSesionMs = finEfectivoSesionMs(sesion, ahora.getTime());
  if (!Number.isFinite(inicioSesionMs) || !Number.isFinite(finSesionMs)) return false;
  if (!Number.isFinite(inicioVentanaMs) || !Number.isFinite(finVentanaMs)) return false;

  // [inicio, fin); si la sesión sigue abierta, hasta `ahora`. Si finSesionMs
  // quedó antes del inicio, no hay solape.
  const finEfectivo = Math.max(inicioSesionMs, finSesionMs);
  return inicioSesionMs < finVentanaMs && finEfectivo > inicioVentanaMs;
}

export function estadoVivo(args: { sesion: SesionCruda | null; ahora: Date; horarioHoy: HorarioDelDia | null }): EstadoVivo {
  const sesion = args.sesion ?? null;
  const ahora = args.ahora;
  const horarioHoy = args.horarioHoy ?? null;
  const ahoraMs = ahora.getTime();

  const horarioTrabaja = horarioHoy?.tipo === "trabaja" ? horarioHoy : null;

  // ---------- ¿latido fresco + sesión abierta? ----------
  let conectadoFisico = false;
  if (sesion && sesion.ended_at == null) {
    const ultimoLatido = msDe(sesion.last_heartbeat_at ?? "");
    if (Number.isFinite(ultimoLatido)) {
      const edadSegundos = (ahoraMs - ultimoLatido) / 1000;
      conectadoFisico = edadSegundos <= HUECO_MAX_SEGUNDOS;
    }
  }

  // ---------- Día sin horario de trabajo ----------
  // Quien se conecta sin horario de trabajo ese día (sin días asignados, libre o
  // feriado) figura conectado: así se ve y se cuentan sus horas (decisión 11/12).
  if (!horarioTrabaja) {
    if (conectadoFisico) return "conectado";
    if (sesion != null) return "desconectado";
    if (horarioHoy == null) return "sin_horario";
    return "fuera_horario"; // hay día (libre/feriado), sin conexión
  }

  // ---------- Día con horario ----------
  const enVentana = enVentanaConTolerancias(ahora, horarioTrabaja);

  if (conectadoFisico) {
    return enVentana ? "conectado" : "fuera_horario";
  }

  // ---------- Sin conexión ----------
  if (sesion == null) {
    return enVentana ? "ausente" : "fuera_horario";
  }

  // Hay sesión pero disconnected (cerrada o latido vencido).
  const sessionSolapa = sesionSolapaVentana(sesion, ahora, horarioTrabaja);
  if (enVentana && !sessionSolapa) return "ausente";
  return "desconectado";
}
