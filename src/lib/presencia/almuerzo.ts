// Almuerzo: solapamiento real con la franja, minutos esperados y minutos
// reales. Funciones puras. Se descuenta SOLO el solapamiento real entre las
// sesiones del día y la franja (nunca 30 min fijos); sin `descontar`, nada.
//
// Franja `Almuerzo` = hora desde / hora hasta del día (HH:MM), `hasta` >
// `desde`. No cruza medianoche. Si `descontar` es false (horarios.
// descontar_almuerzo sin marcar) no se descuenta nada; `almuerzo` null, tampoco.

import type { Almuerzo, HorarioDia, Intervalo } from "./tipos";
import { msDe, tiempoAMinutos, ZONA, zonedDateTimeToUtc } from "./fechas";
import { fusionarPiezas, partirIntervaloPorDia, type PiezaDiaMs } from "./cortes";

const MS_MINUTO = 60_000;

// Re-export por comodidad; lo canónico vive en tipos.
export type { Almuerzo, Intervalo };

// `descontar_almuerzo` por si el llamador lo nombra como en la base.
function seDescuenta(almuerzo: Almuerzo | null | undefined): almuerzo is Almuerzo {
  if (!almuerzo) return false;
  const flag = (almuerzo as unknown as { descontar_almuerzo?: boolean }).descontar_almuerzo;
  return almuerzo.descontar === true || flag === true;
}

function franjaValida(almuerzo: Almuerzo | null | undefined): boolean {
  if (!almuerzo) return false;
  const desde = tiempoAMinutos(almuerzo.desde);
  const hasta = tiempoAMinutos(almuerzo.hasta);
  return Number.isFinite(desde) && Number.isFinite(hasta) && hasta > desde;
}

// ---------- minutosSolapados ----------

// Minutos en común entre dos intervalos [inicio, fin); 0 si no se pisan.
export function minutosSolapados(a: Intervalo, b: Intervalo): number {
  if (!a || !b) return 0;
  // Campos canónicos inicio/fin; acepta started_at/ended_at por las dudas.
  const aInicio = msDe(a.inicio ?? (a as unknown as { started_at: string }).started_at);
  const aFin = msDe(a.fin ?? (a as unknown as { ended_at: string }).ended_at);
  const bInicio = msDe(b.inicio ?? (b as unknown as { started_at: string }).started_at);
  const bFin = msDe(b.fin ?? (b as unknown as { ended_at: string }).ended_at);
  if (![aInicio, aFin, bInicio, bFin].every(Number.isFinite)) return 0;
  const inicio = Math.max(aInicio, bInicio);
  const fin = Math.min(aFin, bFin);
  if (fin <= inicio) return 0;
  return (fin - inicio) / MS_MINUTO;
}

function solapadoSimple(aIni: number, aFin: number, bIni: number, bFin: number): number {
  return Math.max(0, Math.min(aFin, bFin) - Math.max(aIni, bIni));
}

// ---------- esperadoMinutos ----------

// Minutos esperados del día: duración de la ventana; si `almuerzo.descontar`,
// resta la franja de almuerzo SI cae dentro de la ventana. `dia` null → 0.
// Las tolerancias NO reducen los minutos esperados.
export function esperadoMinutos(dia: HorarioDia | null, almuerzo: Almuerzo | null): number {
  if (!dia) return 0;
  const inicio = tiempoAMinutos(dia.entrada);
  const fin = tiempoAMinutos(dia.salida);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio) return 0;

  let esperados = fin - inicio;

  if (seDescuenta(almuerzo) && franjaValida(almuerzo)) {
    const aDesde = tiempoAMinutos(almuerzo.desde);
    const aHasta = tiempoAMinutos(almuerzo.hasta);
    esperados -= solapadoSimple(inicio, fin, aDesde, aHasta);
  }

  return Math.max(0, esperados);
}

// ---------- realesMinutos ----------

// Minutos conectados (sesiones del día; los solapados entre sí no se cuentan
// dos veces); si `almuerzo.descontar`, resta SOLO el solapamiento real con la
// franja. `almuerzo` null / `descontar` false → no se descuenta.
export function realesMinutos(sesiones: Intervalo[], almuerzo: Almuerzo | null): number {
  const piezasEntrada: PiezaDiaMs[] = [];
  for (const s of sesiones ?? []) {
    if (!s) continue;
    const inicioMs = msDe(s.inicio ?? (s as unknown as { started_at: string }).started_at);
    const finMs = msDe(s.fin ?? (s as unknown as { ended_at: string }).ended_at);
    if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs) || finMs <= inicioMs) continue;
    // Corta por día: la franja de almuerzo se descuenta por día calendario.
    piezasEntrada.push(...partirIntervaloPorDia(inicioMs, finMs, ZONA));
  }

  const piezas = fusionarPiezas(piezasEntrada); // por día, sin doble conteo

  let totalMinutos = 0;
  let descuentoMinutos = 0;

  const almuerzoFranja = seDescuenta(almuerzo) && franjaValida(almuerzo) ? almuerzo : null;

  for (const pieza of piezas) {
    totalMinutos += (pieza.finMs - pieza.inicioMs) / MS_MINUTO;
    if (!almuerzoFranja) continue;

    // Franja de ese día calendario.
    const inicioFranja = zonedDateTimeToUtc(pieza.fecha, almuerzoFranja.desde, ZONA);
    const finFranja = zonedDateTimeToUtc(pieza.fecha, almuerzoFranja.hasta, ZONA);
    if (!Number.isFinite(inicioFranja) || !Number.isFinite(finFranja) || finFranja <= inicioFranja) continue;
    descuentoMinutos += solapadoSimple(pieza.inicioMs, pieza.finMs, inicioFranja, finFranja) / MS_MINUTO;
  }

  return Math.max(0, totalMinutos - descuentoMinutos);
}
