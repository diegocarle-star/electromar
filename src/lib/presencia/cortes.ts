// Cortes por día calendario (America/Argentina/Buenos_Aires, IANA — nunca
// offset fijo) y fusión de intervalos solapados. Funciones puras.
//
// - cortarPorDia: cada sesión se parte en cada medianoche local; una sesión
//   que cruza varios días se reparte; las sesiones abiertas (ended_at = null)
//   se cortan hasta `ahora`. Nada se cuenta dos veces; acá no se fusiona.
// - fusionarSolapados: fusiona piezas solapadas (o idénticas) del mismo día
//   sin duplicar minutos; piezas separadas no se pisan; días distintos no se
//   mezclan. Ordenadas por día y por inicio.

import type { SesionCruda, SesionDia } from "./tipos";
import { hoyEnZona, msDe, sumarDiasISO, ZONA, zonedDateTimeToUtc } from "./fechas";

export type PiezaDiaMs = { fecha: string; inicioMs: number; finMs: number };

const MS_MINUTO = 60_000;
export const HUECO_MAXIMO_LATIDO_MS = 120_000;

// Fin efectivo de una sesión. Una abierta con el último latido hace más de
// 120 s terminó realmente en ese latido (la misma regla del cierre de la RPC).
// `respetarUltimoLatido` queda opcional para conservar la firma histórica de
// `cortarPorDia`; todos los consumidores productivos lo activan.
export function finEfectivoSesionMs(
  sesion: SesionCruda,
  ahoraMs: number,
  respetarUltimoLatido = true,
): number {
  if (sesion.ended_at != null) return msDe(sesion.ended_at);
  if (!respetarUltimoLatido || !Number.isFinite(ahoraMs)) return ahoraMs;
  const ultimoLatidoMs = sesion.last_heartbeat_at ? msDe(sesion.last_heartbeat_at) : NaN;
  if (Number.isFinite(ultimoLatidoMs) && ahoraMs - ultimoLatidoMs > HUECO_MAXIMO_LATIDO_MS) {
    return Math.min(ahoraMs, ultimoLatidoMs);
  }
  return ahoraMs;
}

export function sesionViva(sesion: SesionCruda, ahora: Date): boolean {
  if (sesion.ended_at != null) return false;
  const ultimoLatidoMs = sesion.last_heartbeat_at ? msDe(sesion.last_heartbeat_at) : NaN;
  return Number.isFinite(ultimoLatidoMs) && ahora.getTime() - ultimoLatidoMs <= HUECO_MAXIMO_LATIDO_MS;
}

export function haySesionViva(sesiones: SesionCruda[], ahora: Date): boolean {
  return (sesiones ?? []).some((sesion) => sesionViva(sesion, ahora));
}

// El día de Argentina (YYYY-MM-DD) en que cae un instante.
export function fechaEnZona(instante: Date | number, zona: string = ZONA): string {
  return hoyEnZona(instante instanceof Date ? instante : new Date(instante), zona);
}

// Parte el intervalo [inicioMs, finMs) en pedazos recortados a cada medianoche
// local. Devuelve [] si el intervalo está vacío o invertido.
export function partirIntervaloPorDia(inicioMs: number, finMs: number, zona: string = ZONA): PiezaDiaMs[] {
  const piezas: PiezaDiaMs[] = [];
  if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs) || finMs <= inicioMs) return piezas;

  let cursor = inicioMs;
  // Guarda contra bucles por conversiones patológicas (no deberían pasar).
  let vueltas = 0;
  while (cursor < finMs && vueltas < 4000) {
    vueltas++;
    const fechaCursor = fechaEnZona(cursor, zona);
    const proxMedianoche = zonedDateTimeToUtc(sumarDiasISO(fechaCursor, 1), "00:00", zona);
    const tramoFin = Number.isFinite(proxMedianoche) && proxMedianoche > cursor ? Math.min(finMs, proxMedianoche) : finMs;
    piezas.push({ fecha: fechaCursor, inicioMs: cursor, finMs: tramoFin });
    if (tramoFin <= cursor) break; // por las dudas, no quedar pegados
    cursor = tramoFin;
  }
  return piezas;
}

// ---------- cortarPorDia ----------

export function cortarPorDia(
  sesiones: SesionCruda[],
  ahora: Date,
  opciones: { respetarUltimoLatido?: boolean } = {},
): SesionDia[] {
  const ahoraMs = ahora.getTime();
  const respetarUltimoLatido = opciones.respetarUltimoLatido === true;
  const salida: SesionDia[] = [];

  for (const sesion of sesiones ?? []) {
    if (!sesion) continue;
    const inicioMs = msDe(sesion.started_at);
    if (!Number.isFinite(inicioMs)) continue;

    // Con la regla vigente, una abierta stale termina en su último latido;
    // una fresca llega hasta `ahora`; una cerrada, hasta `ended_at`.
    const finMs = finEfectivoSesionMs(sesion, ahoraMs, respetarUltimoLatido);
    if (!Number.isFinite(finMs) || finMs <= inicioMs) continue;

    for (const pieza of partirIntervaloPorDia(inicioMs, finMs, ZONA)) {
      salida.push({
        fecha: pieza.fecha,
        inicio: new Date(pieza.inicioMs).toISOString(),
        fin: new Date(pieza.finMs).toISOString(),
        minutos: (pieza.finMs - pieza.inicioMs) / MS_MINUTO,
      });
    }
  }

  salida.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
  return salida;
}

// ---------- fusionarSolapados ----------

// Fusiona una lista de piezas {fecha, inicioMs, finMs} por día, sin duplicar
// minutos. Se fusionan las que se solapan; las contiguas no hace falta.
// `p.inicioMs < accFin` = solapa.
export function fusionarPiezas(piezas: PiezaDiaMs[]): PiezaDiaMs[] {
  const validas = piezas.filter((p) => Number.isFinite(p.inicioMs) && Number.isFinite(p.finMs) && p.finMs > p.inicioMs);
  validas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.inicioMs - b.inicioMs || a.finMs - b.finMs);

  const acc: PiezaDiaMs[] = [];
  for (const pieza of validas) {
    const ultima = acc[acc.length - 1];
    if (ultima && ultima.fecha === pieza.fecha && pieza.inicioMs < ultima.finMs) {
      ultima.finMs = Math.max(ultima.finMs, pieza.finMs);
    } else {
      acc.push({ ...pieza });
    }
  }
  return acc;
}

export function fusionarSolapados(sesiones: SesionDia[]): SesionDia[] {
  const piezas: PiezaDiaMs[] = [];
  for (const s of sesiones ?? []) {
    if (!s) continue;
    // Campos canónicos inicio/fin; acepta started_at/ended_at por las dudas.
    const inicioMs = msDe(s.inicio ?? (s as unknown as { started_at: string }).started_at);
    const finMs = msDe(s.fin ?? (s as unknown as { ended_at: string }).ended_at);
    if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs)) continue;
    piezas.push({ fecha: s.fecha || fechaEnZona(inicioMs), inicioMs, finMs });
  }

  return fusionarPiezas(piezas).map((p) => ({
    fecha: p.fecha,
    inicio: new Date(p.inicioMs).toISOString(),
    fin: new Date(p.finMs).toISOString(),
    minutos: (p.finMs - p.inicioMs) / MS_MINUTO,
  }));
}

// ---------- sesión viva / tiempo conectado de un día ----------

// Milisegundos conectado en el día `fecha` (sin duplicar solapadas; una abierta
// sin latidos termina en su último latido, no en `ahora`).
export function tiempoConectadoHoyMs(sesiones: SesionCruda[], fecha: string, ahora: Date): number {
  if (!sesiones || sesiones.length === 0 || !Number.isFinite(ahora.getTime())) return 0;
  let total = 0;
  for (const pieza of fusionarSolapados(cortarPorDia(sesiones, ahora, { respetarUltimoLatido: true }))) {
    if (pieza.fecha !== fecha) continue;
    const inicio = msDe(pieza.inicio);
    const fin = msDe(pieza.fin);
    if (Number.isFinite(inicio) && Number.isFinite(fin) && fin > inicio) total += fin - inicio;
  }
  return Math.round(total);
}
