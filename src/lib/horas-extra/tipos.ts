// Tipos puros del módulo de Horas extra. Sin "server-only".

export type EstadoHoraExtra =
  | "pendiente"
  | "aprobada"
  | "rechazada"
  | "rendida"
  | "cancelada"
  | "anulada";

export type TipoEventoHoraExtra =
  | "creada"
  | "aprobada"
  | "rechazada"
  | "rendida"
  | "rendicion_reabierta"
  | "cancelada"
  | "anulada";

export type TipoDiaHoraExtra = "habil" | "finde_feriado";

export type HoraExtra = {
  id: number;
  perfilId: string;
  autorNombre: string | null;
  fecha: string; // YYYY-MM-DD (Argentina)
  horaDesde: string; // HH:MM:SS o HH:MM
  horaHasta: string;
  cruzaMedianoche: boolean;
  inicioEn: string;
  finEn: string;
  duracionMin: number;
  tarea: string;
  solicitadoPor: string | null;
  observaciones: string | null;
  estado: EstadoHoraExtra;
  retroactiva: boolean;
  resueltoPor: string | null;
  resueltoPorNombre: string | null;
  resueltoEn: string | null;
  motivoResolucion: string | null;
  rendicionTexto: string | null;
  rendidaEn: string | null;
  anuladaPor: string | null;
  anuladaPorNombre: string | null;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
  ultimoMensajeEn: string | null;
  ultimoMensajeDe: "usuario" | "admin" | null;
  vistoPorUsuarioEn: string | null;
  vistoPorAdminEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
};

export type EventoHoraExtra = {
  id: number;
  horaExtraId: number;
  tipo: TipoEventoHoraExtra;
  motivo: string | null;
  autorId: string | null;
  autorNombre: string | null;
  creadoEn: string;
};

export type ResumenPersonalHorasExtra = {
  rendidasMin: number;
  aprobadasSinRendirMin: number;
  pendientesMin: number;
  cantidadPendientesRendir: number;
  cantidadPendientes: number;
};

export type RegistroUsuarioHorasExtra = {
  perfilId: string;
  nombre: string;
  rendidasMin: number;
  rendidasHabilMin: number;
  rendidasFindeFeriadoMin: number;
  cantRendidas: number;
  aprobadasSinRendirMin: number;
  cantAprobadasSinRendir: number;
  pendientesMin: number;
  cantPendientes: number;
  rechazadasMin: number;
  cantRechazadas: number;
  anuladasCant: number;
  canceladasCant: number;
};

export type AvisosHorasExtra = {
  // Lado usuario
  resolucionesUsuario: HoraExtra[]; // aprobada, rechazada, anulada o reabierta reciente
  pendientesRendir: HoraExtra[]; // estado aprobada (propias)
  mensajesNuevosMios: number;
  // Lado admin
  pendientesAdmin: HoraExtra[]; // pedidos pendientes de aprobar (otros)
  rendicionesRecientes: HoraExtra[]; // rendidas en las últimas 72 h (otros)
  mensajesNuevosAdmin: number;
};
