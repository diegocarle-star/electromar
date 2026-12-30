// Tipos de Avisos directos. Sin "server-only": los usan el navegador y las pruebas.
import type { MimeAdjunto } from "../chat/adjuntos";

export const TEMAS_AVISO = ["general", "afiliado", "plata", "tarea_vencida"] as const;
export type TemaAviso = (typeof TEMAS_AVISO)[number];

// Las secciones: qué clase de aviso es. No cambia después de enviado.
export const TIPOS_AVISO = ["avance", "alerta", "decision"] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];

// Lo que guarda la base.
export const ESTADOS_AVISO = ["enviado", "aprobado", "rechazado", "anulado"] as const;
export type EstadoAviso = (typeof ESTADOS_AVISO)[number];

// Lo que se ve en pantalla (y por lo que se filtra).
export const ESTADOS_VISIBLES = ["sin_ver", "visto", "espera_decision", "aprobado", "rechazado", "anulado"] as const;
export type EstadoVisible = (typeof ESTADOS_VISIBLES)[number];

export type RolAviso = "remitente" | "destinatario";
export type TipoEventoAviso = "creado" | "visto" | "aprobado" | "rechazado" | "anulado";

// Un archivo tal como viaja a la base.
export type ArchivoRpc = { ruta: string; nombre: string; mime: MimeAdjunto };

export type Destinatario = { id: string; nombre: string };

// Una fila del histórico: sin el detalle.
export type AvisoResumen = {
  id: number;
  soyRemitente: boolean;
  remitenteNombre: string;
  destinatarioNombre: string;
  tema: TemaAviso;
  titulo: string;
  pideDecision: boolean;
  estado: EstadoAviso;
  vistoEn: string | null;
  creadoEn: string;
  pendiente: boolean; // le pide algo a quien mira (lo que cuenta la campana)
  tipo: TipoAviso;
  enEspera: boolean; // una decisión que mandó quien mira, sin contestar ni novedades
  respuestas: number;
};

// Los números de la tarjeta de una sección, para quien mira.
export type ResumenTipo = { tipo: TipoAviso; total: number; porAtender: number; porDecidir: number; enEspera: number };

export type ArchivoAviso = {
  id: string; // se abre en /avisos-directos/archivos/<id>
  nombre: string;
  mime: MimeAdjunto;
  bytes: number;
  subidoPor: string;
  creadoEn: string;
};

export type MensajeAviso = {
  id: number;
  autorId: string;
  autorNombre: string;
  texto: string | null; // null: la respuesta es solo un archivo
  creadoEn: string;
  archivos: ArchivoAviso[];
};

export type EventoAviso = { id: number; tipo: TipoEventoAviso; autorNombre: string; creadoEn: string };

export type AvisoDetalle = {
  id: number;
  miRol: RolAviso;
  remitenteId: string;
  remitenteNombre: string;
  destinatarioId: string;
  destinatarioNombre: string;
  tipo: TipoAviso;
  tema: TemaAviso;
  titulo: string;
  detalle: string;
  pideDecision: boolean;
  estado: EstadoAviso;
  vistoEn: string | null;
  decididoEn: string | null;
  motivo: string | null; // de un rechazo o una anulación
  // Mi novedad sin leer, con el texto exacto de la base: es lo que va a
  // marcarLeido. Nunca pasarla por Date (perdería los microsegundos).
  novedadEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
  archivos: ArchivoAviso[]; // los del aviso; los de cada respuesta van en su mensaje
  mensajes: MensajeAviso[];
  eventos: EventoAviso[];
};

// Lo que manda la pantalla al buscar: "" es "sin filtro".
export type FiltrosAvisos = {
  tipo?: TipoAviso | "";
  tema?: TemaAviso | "";
  estado?: EstadoVisible | "";
  desde?: string; // AAAA-MM-DD
  hasta?: string; // AAAA-MM-DD
  texto?: string;
};

export type ResultadoAviso = { ok?: boolean; error?: string; id?: number };
export type ResultadoBusqueda = ResultadoAviso & { avisos?: AvisoResumen[]; total?: number };
