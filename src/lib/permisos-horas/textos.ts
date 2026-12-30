// Textos visibles y errores traducidos de Permisos por horas. Sin "server-only".
import type { EstadoPermiso, TipoEventoPermiso } from "./tipos";

export const ERROR_GENERICO_PERMISOS = "No pudimos completar la acción. Probá de nuevo.";

// Un texto por cada código que devuelve la base (migración 20261229120000).
export const ERRORES_PERMISOS: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  persona_invalida: "No encontramos a esa persona o ya no está activa.",
  fecha_invalida: "La fecha no es válida: puede ser desde 30 días atrás hasta un año adelante.",
  horas_invalidas: "Las horas no son válidas: tiene que haber al menos 15 minutos entre “Desde qué hora” y “Hasta qué hora”.",
  motivo_invalido: "Elegí un motivo de la lista.",
  comentario_largo: "El comentario es muy largo (máximo 500 caracteres).",
  comentario_obligatorio: 'Con el motivo "Otro" contanos qué pasó en el comentario (al menos 3 letras).',
  permiso_superpuesto: "Ya hay un permiso pendiente o aprobado que se pisa con ese horario.",
  dia_con_inasistencia: "Ese día ya tiene un aviso de inasistencia.",
  archivos_invalidos: "Alguno de los archivos no tiene un formato válido. Subí fotos (JPG, PNG, WebP) o PDF.",
  demasiados_archivos: "Podés subir hasta 5 archivos por permiso.",
  archivo_no_encontrado: "No encontramos un archivo que subiste. Volvé a subirlo.",
  archivo_usado: "Uno de los archivos ya estaba cargado en otro aviso o permiso.",
  archivo_grande: "Algún archivo supera el límite de 4 MB.",
  permiso_no_encontrado: "No encontramos ese permiso.",
  transicion_invalida: "Este permiso ya cambió de estado o ya empezó, y no admite esta acción.",
  estado_invalido: "Esa decisión no es válida.",
  motivo_largo: "El motivo es muy largo (máximo 500 caracteres).",
  motivo_obligatorio: "Contá el motivo.",
  no_resolves_el_tuyo: "No podés resolver ni pedir comprobante de tu propio permiso: debe hacerlo otro administrador.",
};

const CODIGOS = Object.keys(ERRORES_PERMISOS);

export const esErrorConocidoPermiso = (mensaje: string): boolean => CODIGOS.some((c) => mensaje.includes(c));

// Busca el código de la base dentro del mensaje de error y devuelve su texto.
export function textoDeErrorPermiso(mensaje: string): string {
  const codigo = CODIGOS.find((c) => mensaje.includes(c));
  return codigo ? ERRORES_PERMISOS[codigo] : ERROR_GENERICO_PERMISOS;
}

// "09:00" → "9:00", como se escribe en los avisos.
const sinCero = (hora: string) => hora.replace(/^0/, "");

// Controles contra el horario del día (los hace la aplicación, no la base).
type TextosHorario = {
  noTrabaja: string;
  fueraDeJornada: (entrada: string, salida: string) => string;
  todaLaJornada: string;
  almuerzo: string;
};

export const TEXTOS_HORARIO_PERMISO: TextosHorario = {
  noTrabaja: "Ese día no trabajás: no hace falta pedir permiso.",
  fueraDeJornada: (entrada, salida) => `Ese horario está fuera de tu jornada (de ${sinCero(entrada)} a ${sinCero(salida)}).`,
  todaLaJornada: "Ese permiso cubre toda tu jornada. Si no vas a venir, usá “Avisar una inasistencia”.",
  almuerzo: "Ese horario es el de tu almuerzo: no hace falta pedir permiso.",
};

// Los mismos, cuando un admin carga el permiso de otra persona.
export const TEXTOS_HORARIO_PERMISO_OTRO: TextosHorario = {
  noTrabaja: "Esa persona no trabaja ese día: no hace falta el permiso.",
  fueraDeJornada: (entrada, salida) => `Ese horario está fuera de su jornada (de ${sinCero(entrada)} a ${sinCero(salida)}).`,
  todaLaJornada: "Ese permiso cubre toda su jornada. Si no va a venir, cargá una inasistencia.",
  almuerzo: "Ese horario es el de su almuerzo: no hace falta el permiso.",
};

export const NOMBRE_ESTADO_PERMISO: Record<EstadoPermiso, string> = {
  pendiente: "Pendiente",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  cancelado: "Cancelado",
};

export const NOMBRE_EVENTO_PERMISO: Record<TipoEventoPermiso, string> = {
  pedido: "Pedido cargado",
  comprobante_agregado: "Comprobante agregado",
  comprobante_pedido: "Comprobante pedido",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  cancelado: "Cancelado",
};

// Textos de las pantallas (empleado y administración).
export const TEXTOS_PERMISOS = {
  tituloPestana: "Permiso por horas",
  tituloBloque: "Permisos por horas",
  tituloBloqueFaltas: "Inasistencias",
  nuevoPedido: "Pedir permiso por horas",
  ayuda: "Para salir un rato a un trámite o turno y volver. Si no vas a venir en todo el día, avisá una inasistencia.",
  privacidad: "Los motivos y comprobantes los ven solo vos y los administradores.",
  sinPermisos: "Todavía no pediste ningún permiso.",
  dia: "Día",
  desde: "Desde qué hora",
  hasta: "Hasta qué hora",
  horario: "Día y horario",
  cargadoPor: "Cargado por",
  resueltoPor: "Resuelto por",
  comprobante: "Comprobante",
  comprobanteTitulo: "Comprobante (foto o PDF)",
  comprobanteAyuda: "Podés subir el comprobante ahora o más tarde.",
  enviar: "Enviar pedido",
  datos: "Datos del permiso",
  sinComprobante: "Todavía no hay comprobante.",
  pedidoTitulo: "Te pidieron el comprobante",
  pedidoDetalle: "Subilo para que los administradores puedan resolver el pedido.",
  pedidoDetalleResuelto: "Subí la foto o el PDF del comprobante.",
  agregarComprobante: "Agregar comprobante",
  mostrarComprobante: "Agregar un comprobante",
  subirComprobante: "Subir comprobante",
  cancelar: "Cancelar el permiso",
  confirmarCancelar: "¿Cancelás este permiso?",
  siCancelar: "Sí, cancelar el permiso",
  aprobar: "Aprobar",
  rechazar: "Rechazar",
  pedirComprobante: "Pedir comprobante",
  cambiarDecision: "Cambiar la decisión",
  confirmarAprobar: "¿Aprobás este permiso?",
  confirmarPedir: "¿Le pedís el comprobante a esta persona? Le va a llegar un aviso.",
  confirmarCambio: (estado: string) => `Vas a pasar el permiso a “${estado}”.`,
  propioResolver: "Lo tiene que resolver otro administrador.",
  cargarPorOtra: "Cargar permiso por otra persona",
  tituloNueva: "Cargar un permiso por otra persona",
  bajadaNueva: "Para cuando lo piden por teléfono o por otro medio.",
  personaCarga: "¿De quién es el permiso?",
  sinPersonas: "No hay otras personas activas para cargarles un permiso.",
  paraTuPedido: "Para pedir un permiso propio usá Mi jornada.",
  soloConEstado: "Con un estado elegido se muestran solo las inasistencias.",
  sinResultados: "No hay permisos con estos filtros.",
  sinPermisosAdmin: "Todavía no hay pedidos de permiso.",
  captionLista: "Permisos por horas, los pendientes primero",
  captionRegistro: "Permisos por horas por persona en el mes elegido",
  colAprobados: "Aprobados",
  colHoras: "Horas aprobadas",
  colPendientes: "Pendientes",
  colRechazados: "Rechazados",
  sinRegistro: "Nadie pidió permisos en este mes.",
  errorCarga: "No se pudieron cargar los permisos. Probá de nuevo en un rato.",
  // Presencia y "Notificaciones del día".
  dePermisoHasta: (hasta: string) => `De permiso hasta las ${hasta}`,
  marca: (desde: string, hasta: string) => `Permiso ${desde}–${hasta}`,
  columnaMinutos: "Permiso (minutos)",
  campana: {
    tipoEnVoz: "Permisos por horas",
    porResolver: (n: number) => (n === 1 ? "1 pedido de permiso por resolver" : `${n} pedidos de permiso por resolver`),
    irAInasistencias: "Ir a Inasistencias",
    aprobado: "Tu permiso fue aprobado",
    rechazado: "Tu permiso fue rechazado",
    comprobante: "Te pidieron el comprobante de tu permiso",
    verPermiso: "Ver el permiso",
  },
  permisosDe: (nombre: string) => `Permiso de ${nombre}`,
  verDetalleDe: (nombre: string, cuando: string) => `Ver el permiso de ${nombre} del ${cuando}`,
} as const;
