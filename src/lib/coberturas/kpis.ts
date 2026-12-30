// Indicadores de tiempos, alerta de dispensa reciente y ahorro (Coberturas especiales, Etapa 2).
// Funciones puras (el "hoy" entra como parámetro). Sin "server-only".
import { diasEntre, esFecha } from "./cronicidad";
import type { EstadoPedido } from "./estados";

export const DIAS_ALERTA_DISPENSA = 30;

function diasEntreValidas(desde: string | null | undefined, hasta: string | null | undefined): number | null {
  if (!esFecha(desde) || !esFecha(hasta)) return null;
  const dias = diasEntre(desde, hasta);
  return dias >= 0 ? dias : null;
}

export const diasHastaCompra = (pedido: {
  fechaRecepcion: string | null | undefined;
  fechaAutorizacion: string | null | undefined;
}): number | null => diasEntreValidas(pedido.fechaRecepcion, pedido.fechaAutorizacion);

export const diasHastaDispensa = (pedido: {
  fechaRecepcion: string | null | undefined;
  fechaDispensa: string | null | undefined;
}): number | null => diasEntreValidas(pedido.fechaRecepcion, pedido.fechaDispensa);

export function huboDispensaReciente(
  ultimaDispensa: string | null | undefined,
  hoy: string,
  dias = DIAS_ALERTA_DISPENSA,
): boolean {
  const transcurridos = diasEntreValidas(ultimaDispensa, hoy);
  return transcurridos !== null && transcurridos <= dias;
}

export type ResumenKpis = {
  activos: number;
  dispensados: number;
  promedioDiasCompra: number | null;
  promedioDiasDispensa: number | null;
  ahorroTotalVsGuia: number;
};

const promedio = (valores: number[]): number | null => {
  if (valores.length === 0) return null;
  const suma = valores.reduce((acc, v) => acc + v, 0);
  return Math.round((suma / valores.length) * 10) / 10;
};

export function resumenKpis(
  pedidos: readonly {
    estado: EstadoPedido;
    fechaRecepcion: string;
    fechaAutorizacion: string | null;
    fechaDispensa: string | null;
    precioGuia: number | null;
    montoAdjudicado: number | null;
  }[],
): ResumenKpis {
  let activos = 0;
  let dispensados = 0;
  const compras: number[] = [];
  const dispensas: number[] = [];
  let ahorro = 0;

  for (const p of pedidos) {
    if (p.estado === "anulado") continue;
    activos += 1;
    if (p.estado === "dispensado") dispensados += 1;

    const dc = diasHastaCompra(p);
    if (dc !== null) compras.push(dc);

    const dd = diasHastaDispensa(p);
    if (dd !== null) dispensas.push(dd);

    if (typeof p.precioGuia === "number" && p.precioGuia > 0 && typeof p.montoAdjudicado === "number" && p.montoAdjudicado > 0) {
      ahorro += p.precioGuia - p.montoAdjudicado;
    }
  }

  return {
    activos,
    dispensados,
    promedioDiasCompra: promedio(compras),
    promedioDiasDispensa: promedio(dispensas),
    ahorroTotalVsGuia: Math.round(ahorro * 100) / 100,
  };
}
