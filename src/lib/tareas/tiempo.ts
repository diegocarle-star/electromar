// Cálculos de tiempo de Tareas: funciones puras (sin base ni red), probadas
// en pruebas/tareas. Sin "server-only": las usan también componentes del navegador.
//
// "Vencida" NO se guarda en la base: se calcula acá con la hora de quien mira
// (abierta y con la fecha límite pasada). Una vencida queda BLOQUEADA por plazo
// hasta que alguien con el permiso la habilita con una nueva fecha límite
// (habilitadaHasta); la fecha original (venceEn) no cambia nunca después de vencer. Todas reciben `ahora` como dato para
// poder probarlas con horas fijas. Las horas se muestran siempre en hora de
// Argentina, aunque el servidor esté en UTC.

import { hoyAR, ZONA } from "../novedades/fechas";
import type { EstadoTarea } from "./textos";

export const MINUTO = 60_000;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;

// Lo mínimo que necesitan los cálculos (fechas como texto ISO, igual que
// vienen de la base).
export type TiemposTarea = {
  estado: EstadoTarea;
  venceEn: string;
  completadaEn: string | null;
  habilitadaHasta?: string | null; // nueva fecha límite al habilitarla (null = nunca se habilitó)
};

const ms = (iso: string) => new Date(iso).getTime();

export const estaAbierta = (t: { estado: EstadoTarea }) => t.estado === "pendiente" || t.estado === "bloqueada";

// A la hora exacta todavía no venció; un milisegundo después, sí.
export function estaVencida(t: TiemposTarea, ahora: Date): boolean {
  return estaAbierta(t) && ahora.getTime() > ms(t.venceEn);
}

// Vencida pero con una nueva fecha límite vigente (a la hora exacta todavía vale,
// igual que en la base).
export function estaHabilitada(t: TiemposTarea, ahora: Date): boolean {
  return estaVencida(t, ahora) && Boolean(t.habilitadaHasta) && ahora.getTime() <= ms(t.habilitadaHasta as string);
}

// Vencida y sin una nueva fecha vigente: el asignado no puede hacer nada hasta
// que se la habiliten (lo controla la base, cambiar_estado_tarea).
export const estaBloqueadaPorPlazo = (t: TiemposTarea, ahora: Date) => estaVencida(t, ahora) && !estaHabilitada(t, ahora);

// La fecha límite que corre ahora: la nueva si la habilitaron, si no la original.
export const fechaLimiteActual = (t: TiemposTarea) => t.habilitadaHasta || t.venceEn;

// Abierta, con la fecha límite actual todavía por delante y a 24 h o menos.
// Sirve para la original y también para la nueva de una habilitada.
export function estaPorVencer(t: TiemposTarea, ahora: Date): boolean {
  if (!estaAbierta(t)) return false;
  const falta = ms(fechaLimiteActual(t)) - ahora.getTime();
  return falta >= 0 && falta <= DIA;
}

// Cuánto falta para la fecha límite ORIGINAL (negativo si ya pasó).
export const faltaPara = (t: TiemposTarea, ahora: Date) => ms(t.venceEn) - ahora.getTime();

// Cuánto falta para la fecha límite actual (la nueva, si la habilitaron).
export const faltaParaLimite = (t: TiemposTarea, ahora: Date) => ms(fechaLimiteActual(t)) - ahora.getTime();

// Vencimientos del día para el inicio (pedido de Baltazar, F1):
// - hoy: abiertas que todavía no vencieron y cuya fecha límite actual (la
//   original o la nueva, si la habilitaron) cae HOY en Argentina;
// - vencidas: las bloqueadas por plazo (vencieron y nadie las habilitó).
// Una habilitada cuya nueva fecha es hoy cuenta en "hoy", no en las dos.
export type Vencimientos = { hoy: number; vencidas: number };

export function clasificarVencimientos(tareas: TiemposTarea[], ahora: Date): Vencimientos {
  const dia = hoyAR(ahora);
  const r: Vencimientos = { hoy: 0, vencidas: 0 };
  for (const t of tareas) {
    if (!estaAbierta(t)) continue;
    if (estaBloqueadaPorPlazo(t, ahora)) {
      r.vencidas++;
      continue;
    }
    const limite = new Date(fechaLimiteActual(t));
    if (limite.getTime() >= ahora.getTime() && hoyAR(limite) === dia) r.hoy++;
  }
  return r;
}

// Retraso de una completada contra la fecha límite ORIGINAL (venceEn): un admin
// solo la mueve antes de que venza, y habilitarla no la cambia, así que una
// habilitada sigue contando como tarde. 0 o menos = a tiempo. null si no está completada.
export function retraso(t: TiemposTarea): number | null {
  if (t.estado !== "completada" || !t.completadaEn) return null;
  return ms(t.completadaEn) - ms(t.venceEn);
}

export const completadaTarde = (t: TiemposTarea) => (retraso(t) ?? 0) > 0;

// El aviso "completada tarde" a los admins dura 24 h desde que se completó.
export function completadaTardeVisible(t: TiemposTarea, ahora: Date): boolean {
  if (!completadaTarde(t) || !t.completadaEn) return false;
  const desde = ahora.getTime() - ms(t.completadaEn);
  return desde >= 0 && desde < DIA;
}

// "45 min", "3 h 20 min", "2 días 4 h". Redondea hacia abajo al minuto;
// menos de un minuto se muestra como "1 min".
export function formatoDuracion(milis: number): string {
  const minutos = Math.max(1, Math.floor(Math.abs(milis) / MINUTO));
  const dias = Math.floor(minutos / (24 * 60));
  const horas = Math.floor((minutos % (24 * 60)) / 60);
  const mins = minutos % 60;
  if (dias > 0) {
    const d = dias === 1 ? "1 día" : `${dias} días`;
    return horas > 0 ? `${d} ${horas} h` : d;
  }
  if (horas > 0) return mins > 0 ? `${horas} h ${mins} min` : `${horas} h`;
  return `${mins} min`;
}

const PARTES_AR = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partesAR(fecha: Date) {
  const p = Object.fromEntries(PARTES_AR.formatToParts(fecha).map((x) => [x.type, x.value]));
  return { anio: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute };
}

// "25/11 17:30" en hora de Argentina.
export function fechaHoraAR(iso: string): string {
  const p = partesAR(new Date(iso));
  return `${p.dia}/${p.mes} ${p.hora}:${p.minuto}`;
}

// "25/11/2026 17:30" en hora de Argentina (para el detalle y el historial).
export function fechaHoraLargaAR(iso: string): string {
  const p = partesAR(new Date(iso));
  return `${p.dia}/${p.mes}/${p.anio} ${p.hora}:${p.minuto}`;
}

// El valor de un <input type="datetime-local"> para ese instante, en hora
// de Argentina: "2026-11-24T23:40".
export function paraInput(fecha: Date): string {
  const p = partesAR(fecha);
  return `${p.anio}-${p.mes}-${p.dia}T${p.hora}:${p.minuto}`;
}

// ¿Es un valor "AAAA-MM-DDTHH:MM" que existe?
export function esHoraLocal(texto: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(texto);
  if (!m) return false;
  const [anio, mes, dia, hora, minuto] = m.slice(1).map(Number);
  const f = new Date(Date.UTC(anio, mes - 1, dia, hora, minuto));
  return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia && hora < 24 && minuto < 60;
}

// ¿La hora elegida (hora de Argentina) es más adelante que ahora? Como los
// dos textos tienen el mismo formato, alcanza con compararlos como texto.
// (La que manda es la base; esto es para avisar antes de enviar.)
export const esFutura = (local: string, ahora: Date) => esHoraLocal(local) && local > paraInput(ahora);
