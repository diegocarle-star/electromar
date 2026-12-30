// Qué permisos van a "Notificaciones del día": función pura con `ahora` por
// parámetro. Sin motivos, comentarios, nombres ni horario.
import { limiteResolucion } from "../inasistencias/avisos";
import type { EstadoPermiso } from "./tipos";

export type TipoAvisoPermiso = "aprobado" | "rechazado" | "comprobante";

export type PermisoPropio = {
  id: number;
  estado: EstadoPermiso;
  fecha: string;
  resueltoEn: string | null;
  // La base lo vuelve a null cuando se sube el comprobante.
  comprobantePedidoEn: string | null;
};

export type AvisoPermiso = { id: number; tipo: TipoAvisoPermiso; instante: string; fecha: string };

export type AvisosPermisos = {
  pendientesAdmin: number; // administradores: pedidos de otros por resolver
  propios: AvisoPermiso[];
};

export function avisosPropiosPermisos(filas: readonly PermisoPropio[], ahora: Date): AvisoPermiso[] {
  const limite = Date.parse(limiteResolucion(ahora));
  const salida: AvisoPermiso[] = [];
  for (const f of filas) {
    if (f.estado === "cancelado") continue;
    if ((f.estado === "aprobado" || f.estado === "rechazado") && f.resueltoEn && Date.parse(f.resueltoEn) >= limite) {
      salida.push({ id: f.id, tipo: f.estado, instante: f.resueltoEn, fecha: f.fecha });
    }
    if (f.comprobantePedidoEn) salida.push({ id: f.id, tipo: "comprobante", instante: f.comprobantePedidoEn, fecha: f.fecha });
  }
  return salida.sort((a, b) => Date.parse(b.instante) - Date.parse(a.instante) || b.id - a.id);
}
