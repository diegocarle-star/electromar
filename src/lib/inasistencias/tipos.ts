// Tipos de Inasistencias. Sin "server-only": los usan el navegador y las pruebas.
import type { MimeAdjunto } from "../chat/adjuntos";
import type { EstadoDia } from "../presencia/tipos";

export const ESTADOS_INASISTENCIA = ["avisada", "justificada", "no_justificada", "cancelada"] as const;
export type EstadoInasistencia = (typeof ESTADOS_INASISTENCIA)[number];

export const MOTIVOS = [
  "enfermedad",
  "turno_medico",
  "familiar_enfermo",
  "examen",
  "tramite",
  "mudanza",
  "fallecimiento_familiar",
  "otro",
] as const;
export type Motivo = (typeof MOTIVOS)[number];

// Lo que cubre días en Presencia: lo que devuelve inasistencias_dias (nunca
// motivo, comentario ni archivos) y las vacaciones aprobadas (vacaciones_dias).
export type AvisoDias = { perfil_id: string; desde: string; hasta: string; estado: EstadoInasistencia | "vacaciones" };

// Lo que un aviso vigente o unas vacaciones ponen en un día de Presencia al superponerse.
export type EstadoAviso = "aviso" | "justificada" | "no_justificada" | "vacaciones";

// Estado de un día de Presencia una vez superpuesto el aviso.
export type EstadoVista = EstadoDia | EstadoAviso;

// Un archivo tal como viaja a la base (ver avisar_inasistencia).
export type ArchivoRpc = { ruta: string; nombre: string; mime: MimeAdjunto };

export type ArchivoInasistencia = {
  id: string;
  nombre: string;
  mime: MimeAdjunto;
  bytes: number;
  subidoPor: string;
  creadoEn: string;
};

export type TipoEventoInasistencia =
  | "avisada"
  | "certificado_agregado"
  | "certificado_pedido"
  | "justificada"
  | "no_justificada"
  | "cancelada";

export type EventoInasistencia = {
  id: number;
  tipo: TipoEventoInasistencia;
  motivo: string | null;
  autorId: string | null;
  autorNombre: string | null;
  creadoEn: string;
};

export type Inasistencia = {
  id: number;
  perfilId: string;
  perfilNombre: string | null;
  desde: string;
  hasta: string;
  motivo: Motivo;
  comentario: string | null;
  estado: EstadoInasistencia;
  cargadaPor: string;
  cargadaPorNombre: string;
  certificadoPedidoEn: string | null;
  resueltaPor: string | null;
  resueltaPorNombre: string | null;
  resueltaEn: string | null;
  motivoResolucion: string | null;
  creadoEn: string;
  actualizadoEn: string;
  archivos: ArchivoInasistencia[];
  eventos: EventoInasistencia[];
};

export type FiltrosInasistencias = { persona?: string; estado?: EstadoInasistencia; mes?: string };
