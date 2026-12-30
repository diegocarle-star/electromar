// Tipos de Permisos por horas. Sin "server-only": los usan el navegador y las pruebas.
import type { ArchivoInasistencia, Motivo } from "../inasistencias/tipos";

export const ESTADOS_PERMISO = ["pendiente", "aprobado", "rechazado", "cancelado"] as const;
export type EstadoPermiso = (typeof ESTADOS_PERMISO)[number];

export type TramoPermiso = { desde: string; hasta: string }; // "HH:MM"

// Lo que devuelve permisos_horas_dias (solo aprobados): nunca motivo, comentario ni archivos.
export type PermisoDia = TramoPermiso & { perfil_id: string; fecha: string };

export type TipoEventoPermiso = "pedido" | "comprobante_agregado" | "comprobante_pedido" | "aprobado" | "rechazado" | "cancelado";

export type EventoPermiso = {
  id: number;
  tipo: TipoEventoPermiso;
  motivo: string | null;
  autorId: string | null;
  autorNombre: string | null;
  creadoEn: string;
};

export type PermisoHoras = {
  id: number;
  perfilId: string;
  perfilNombre: string | null;
  fecha: string;
  desde: string; // "HH:MM"
  hasta: string; // "HH:MM"
  motivo: Motivo;
  comentario: string | null;
  estado: EstadoPermiso;
  cargadoPor: string;
  cargadoPorNombre: string;
  comprobantePedidoEn: string | null;
  resueltoPor: string | null;
  resueltoPorNombre: string | null;
  resueltoEn: string | null;
  motivoResolucion: string | null;
  creadoEn: string;
  actualizadoEn: string;
  archivos: ArchivoInasistencia[];
  eventos: EventoPermiso[];
};

export type FiltrosPermisos = { persona?: string; estado?: EstadoPermiso; mes?: string };
