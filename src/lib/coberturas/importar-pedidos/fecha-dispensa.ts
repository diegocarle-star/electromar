// Fecha de dispensa: se toma de las celdas candidatas (en orden de prioridad) y solo se
// acepta si es coherente con el pedido (no anterior a la recepción ni a la compra, ni
// futura). Las fechas sin año toman el de la compra; si la entrega cae antes que la compra
// dentro de ese año (compra en diciembre, entrega en enero) se prueba con el año siguiente.
import { parsearFechaExcel } from "./parsear";
import type { TipoProblemaPedido } from "./tipos";

export type ContextoDispensa = {
  recepcion: string;
  compra: string | null;
  hoy: string;
  avisar: (t: TipoProblemaPedido) => void;
};

const anioDe = (iso: string): number => Number(iso.slice(0, 4));

function esCoherente(fecha: string, ctx: ContextoDispensa): boolean {
  return fecha >= ctx.recepcion && (ctx.compra === null || fecha >= ctx.compra) && fecha <= ctx.hoy;
}

type Lectura = { fecha: string | null; huboFecha: boolean };

// Una celda candidata: fecha completa (con año) o, si no la tiene, día/mes con el año de referencia.
function leerCandidata(celda: unknown, ctx: ContextoDispensa): Lectura {
  const completa = parsearFechaExcel(celda, ctx.hoy);
  if (completa.fecha) return { fecha: esCoherente(completa.fecha, ctx) ? completa.fecha : null, huboFecha: true };
  if (completa.problema === "fecha_futura") {
    ctx.avisar(completa.problema);
    return { fecha: null, huboFecha: false };
  }

  const anioBase = anioDe(ctx.compra ?? ctx.recepcion);
  let huboFecha = false;
  for (const anio of [anioBase, anioBase + 1]) {
    const sinAnio = parsearFechaExcel(celda, ctx.hoy, anio);
    if (!sinAnio.fecha) continue;
    huboFecha = true;
    if (esCoherente(sinAnio.fecha, ctx)) return { fecha: sinAnio.fecha, huboFecha };
  }
  if (!huboFecha && completa.problema) ctx.avisar(completa.problema);
  return { fecha: null, huboFecha };
}

export function resolverFechaDispensa(candidatas: readonly unknown[], ctx: ContextoDispensa): string | null {
  let huboFechaIncoherente = false;
  for (const celda of candidatas) {
    const lectura = leerCandidata(celda, ctx);
    if (lectura.fecha) return lectura.fecha;
    huboFechaIncoherente = huboFechaIncoherente || lectura.huboFecha;
  }
  if (huboFechaIncoherente) ctx.avisar("fecha_dispensa_dudosa");
  return null;
}
