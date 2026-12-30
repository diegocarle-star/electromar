// Cómo se muestra un permiso y qué botones tiene cada uno. Funciones puras, sin "server-only".
import { TEXTOS_INASISTENCIAS } from "../inasistencias/textos";
import { fechaCorta } from "../novedades/fechas";
import { TEXTOS_HORARIO_PERMISO, TEXTOS_HORARIO_PERMISO_OTRO, TEXTOS_PERMISOS } from "./textos";
import type { EstadoPermiso, PermisoHoras } from "./tipos";
import { puedeCancelarElDueno } from "./validar";

// "de 10:00 a 12:00"
export const horarioPermiso = (desde: string, hasta: string): string => `de ${desde} a ${hasta}`;

// "11/01/2027, de 10:00 a 12:00"
export const cuandoPermiso = (fecha: string, desde: string, hasta: string): string =>
  `${fechaCorta(fecha)}, ${horarioPermiso(desde, hasta)}`;

// "3 h 30 min", "1 h" o "45 min".
export function duracionTexto(minutos: number): string {
  const [horas, resto] = [Math.floor(minutos / 60), minutos % 60];
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

// La base borra el pedido cuando se sube un comprobante: si está, falta.
export const comprobantePedidoPendiente = (permiso: Pick<PermisoHoras, "estado" | "comprobantePedidoEn">): boolean =>
  Boolean(permiso.comprobantePedidoEn) && permiso.estado !== "cancelado";

export type AccionAdminPermiso = "aprobar" | "rechazar" | "cambiar" | "pedir" | "cancelar";

// Lo que puede hacer un administrador (la base vuelve a controlarlo). En el
// propio valen las reglas del dueño (P10); en uno ajeno, todo menos revivir un cancelado.
export function accionesDelAdmin(
  permiso: Pick<PermisoHoras, "estado" | "fecha" | "desde" | "comprobantePedidoEn">,
  esPropio: boolean,
  ahora: Date,
): AccionAdminPermiso[] {
  if (permiso.estado === "cancelado") return [];
  if (esPropio) return puedeCancelarElDueno(permiso, ahora) ? ["cancelar"] : [];
  const decision: AccionAdminPermiso[] = permiso.estado === "pendiente" ? ["aprobar", "rechazar"] : ["cambiar"];
  const pedir: AccionAdminPermiso[] = comprobantePedidoPendiente(permiso) ? [] : ["pedir"];
  return [...decision, ...pedir, "cancelar"];
}

// Con el permiso ya resuelto, el comprobante no destraba nada: texto neutro.
export const detallePedidoComprobante = (estado: EstadoPermiso): string =>
  estado === "pendiente" ? TEXTOS_PERMISOS.pedidoDetalle : TEXTOS_PERMISOS.pedidoDetalleResuelto;

// Si el permiso cubre toda la jornada, lo que corresponde es una inasistencia:
// el formulario ofrece el enlace junto al error (P6).
export function enlaceTodaLaJornada(error: string | null, comoAdmin: boolean): { href: string; texto: string } | null {
  const esTodaLaJornada = error === TEXTOS_HORARIO_PERMISO.todaLaJornada || error === TEXTOS_HORARIO_PERMISO_OTRO.todaLaJornada;
  if (!esTodaLaJornada) return null;
  return comoAdmin
    ? { href: "/admin/inasistencias/nueva", texto: TEXTOS_INASISTENCIAS.cargarPorOtra }
    : { href: "/mi-jornada/inasistencias/nueva", texto: TEXTOS_INASISTENCIAS.nuevoAviso };
}
