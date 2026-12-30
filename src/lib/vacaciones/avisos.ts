// Qué vacaciones van a "Notificaciones del día" (la campana): funciones puras
// con `ahora` por parámetro, probadas en pruebas/vacaciones. Sin motivos,
// observaciones ni nombres: solo ids, estados y fechas.
import type { EstadoPedido } from "./tipos";

// Cuánto tiempo avisa un pedido resuelto o cargado.
export const DIAS_AVISO_VACACIONES = 7;
const MS_DIA = 86_400_000;

// Lo que se necesita de un pedido propio para decidir si avisa.
export type PedidoPropio = {
  id: number;
  estado: EstadoPedido;
  desde: string;
  hasta: string;
  resueltoEn: string | null; // null: pendiente, o cancelado por su dueño
  cargadoPorOtro: boolean;
};

export type AvisoVacaciones = {
  id: number;
  estado: Exclude<EstadoPedido, "pendiente">;
  cargada: boolean; // la cargó un administrador, ya aprobada
  instante: string; // resuelto_en
  desde: string;
  hasta: string;
};

export type AvisosVacaciones = {
  pendientesAdmin: number; // administradores: pedidos de otros por resolver
  propios: AvisoVacaciones[];
};

export const SIN_AVISOS_VACACIONES: AvisosVacaciones = { pendientesAdmin: 0, propios: [] };

// Desde cuándo una resolución todavía avisa (ISO), para filtrar en la consulta.
export const limiteAvisoVacaciones = (ahora: Date): string =>
  new Date(ahora.getTime() - DIAS_AVISO_VACACIONES * MS_DIA).toISOString();

export function avisosPropiosVacaciones(filas: readonly PedidoPropio[], ahora: Date): AvisoVacaciones[] {
  const limite = ahora.getTime() - DIAS_AVISO_VACACIONES * MS_DIA;
  const salida: AvisoVacaciones[] = [];
  for (const f of filas) {
    if (f.estado === "pendiente" || !f.resueltoEn || !(Date.parse(f.resueltoEn) >= limite)) continue;
    salida.push({ id: f.id, estado: f.estado, cargada: f.cargadoPorOtro, instante: f.resueltoEn, desde: f.desde, hasta: f.hasta });
  }
  return salida.sort((a, b) => Date.parse(b.instante) - Date.parse(a.instante) || b.id - a.id);
}
