// Cálculos puros de recupero SUR por ítem y pedido (Coberturas especiales, Etapa 2).
// Sin "server-only": los usan el servidor y la UI.
import type { EstadoPedido, EstadoSurPedido } from "./estados";

export type ItemSur = {
  id: number;
  aplicaSur: boolean;
  montoSur: number | null;
};

export type DesgloseItem = {
  item_id: number;
  importe: number;
};

const redondear2 = (n: number) => Math.round(n * 100) / 100;

export function totalRecuperableSur(items: readonly Pick<ItemSur, "aplicaSur" | "montoSur">[]): number {
  let suma = 0;
  for (const item of items) {
    if (!item.aplicaSur || typeof item.montoSur !== "number" || !Number.isFinite(item.montoSur) || item.montoSur <= 0) {
      continue;
    }
    suma += item.montoSur;
  }
  return redondear2(suma);
}

export const tieneItemsSur = (items: readonly Pick<ItemSur, "aplicaSur">[]): boolean =>
  items.some((item) => item.aplicaSur);

export const itemsSurSinMonto = <T extends Pick<ItemSur, "aplicaSur" | "montoSur">>(items: readonly T[]): T[] =>
  items.filter((item) => item.aplicaSur && (item.montoSur === null || item.montoSur <= 0));

// Precarga monto_sur desde el desglose de la cotización solo para ítems SUR que aún no tienen monto.
export function precargarMontosSur(
  items: readonly ItemSur[],
  desglose: readonly DesgloseItem[] | null | undefined,
): Record<number, number> {
  if (!desglose || desglose.length === 0) return {};
  const porItem = new Map<number, number>();
  for (const d of desglose) {
    if (typeof d.importe !== "number" || !Number.isFinite(d.importe)) continue;
    const monto = redondear2(d.importe);
    if (monto > 0) porItem.set(d.item_id, monto);
  }
  const resultado: Record<number, number> = {};
  for (const item of items) {
    if (!item.aplicaSur || (item.montoSur !== null && item.montoSur > 0)) continue;
    const monto = porItem.get(item.id);
    if (monto !== undefined) resultado[item.id] = monto;
  }
  return resultado;
}

export type ResumenSur = {
  pendiente: { cantidad: number; monto: number };
  presentado: { cantidad: number; monto: number };
  cobrado: { cantidad: number; monto: number };
  totalRecuperable: number;
};

export function resumenSur(
  pedidos: readonly {
    estado: EstadoPedido;
    surEstado: EstadoSurPedido;
    items: readonly Pick<ItemSur, "aplicaSur" | "montoSur">[];
  }[],
): ResumenSur {
  const resumen: ResumenSur = {
    pendiente: { cantidad: 0, monto: 0 },
    presentado: { cantidad: 0, monto: 0 },
    cobrado: { cantidad: 0, monto: 0 },
    totalRecuperable: 0,
  };
  for (const p of pedidos) {
    if (p.estado === "anulado" || p.surEstado === "no_aplica") continue;
    const monto = totalRecuperableSur(p.items);
    const bloque = resumen[p.surEstado];
    bloque.cantidad += 1;
    bloque.monto = redondear2(bloque.monto + monto);
    resumen.totalRecuperable = redondear2(resumen.totalRecuperable + monto);
  }
  return resumen;
}
