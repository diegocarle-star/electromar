// Textos visibles y errores traducidos del módulo Horas extra. Sin "server-only".
import type { EstadoHoraExtra, TipoEventoHoraExtra } from "./tipos";

export const ERROR_GENERICO_HORAS_EXTRA = "No pudimos completar la acción. Probá de nuevo.";

export const ERRORES_HORAS_EXTRA: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  datos_invalidos: "Faltan datos obligatorios o el formato no es válido.",
  fecha_fuera_de_rango: "La fecha está fuera del rango permitido (hasta 1 año atrás o 6 meses adelante).",
  duracion_invalida: "La duración debe ser de entre 15 minutos y 16 horas.",
  tarea_invalida: "Contá la tarea o motivo (entre 3 y 500 caracteres).",
  solicitado_invalido: "Quién lo solicitó va en una sola línea (máximo 120 caracteres).",
  observaciones_largas: "Las observaciones son muy largas (máximo 1000 caracteres).",
  horario_superpuesto: "Ya tenés un pedido de horas extra activo en esa franja horaria.",
  hora_extra_no_encontrada: "No encontramos ese pedido de horas extra.",
  no_podes_resolver_la_propia: "No podés aprobar, rechazar ni reabrir tus propias horas extra; debe hacerlo otro administrador.",
  decision_invalida: "Decisión inválida.",
  estado_invalido: "Este pedido ya cambió de estado y no admite esta acción.",
  motivo_obligatorio: "Contá el motivo.",
  motivo_largo: "El motivo es muy largo (máximo 500 caracteres).",
  rendicion_invalida: "Contá lo que hiciste realmente (entre 5 y 2000 caracteres).",
  hora_extra_cerrada: "Este pedido está cancelado o anulado: el chat quedó de solo lectura.",
  texto_vacio: "Escribí un mensaje o adjuntá un archivo.",
  texto_largo: "El mensaje es muy largo (máximo 2000 caracteres).",
  demasiados_mensajes: "Escribiste muchos mensajes seguidos. Esperá un rato antes de mandar otro.",
  adjunto_invalido: "El archivo no corresponde a este chat o tiene un formato inválido.",
  adjunto_no_encontrado: "No encontramos el archivo adjunto. Volvé a subirlo.",
  adjunto_usado: "Ese archivo ya fue enviado en otro mensaje.",
  adjunto_grande: "El archivo supera el límite de 4 MB.",
};

export const ESTADO_ETIQUETA: Record<EstadoHoraExtra, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada · falta rendir",
  rechazada: "Rechazada",
  rendida: "Rendida",
  cancelada: "Cancelada",
  anulada: "Anulada",
};

export const EVENTO_ETIQUETA: Record<TipoEventoHoraExtra, string> = {
  creada: "Pedido enviado",
  aprobada: "Aprobado",
  rechazada: "Rechazado",
  rendida: "Lo realizado cargado (asentado)",
  rendicion_reabierta: "Rendición reabierta",
  cancelada: "Cancelado por el usuario",
  anulada: "Anulado por administración",
};

export const TEXTOS_HORAS_EXTRA = {
  tituloMias: "Horas extra",
  bajadaMias: "Cargá tus pedidos de horas extra, consultá su aprobación y asentá qué hiciste realmente.",
  tituloAdmin: "Horas extra",
  bajadaAdmin: "Aprobá o rechazá pedidos de horas extra, dejá devoluciones y consultá el registro por usuario.",
  tabPresencia: "Mi presencia",
  tabHorasExtra: "Horas extra",
  tabPedidosAdmin: "Pedidos",
  tabRegistroAdmin: "Registro por usuario",
  privacidad: "No escribas datos personales de afiliados ni de salud en los pedidos, rendiciones o mensajes.",
  volverMias: "← Volver a mis horas extra",
  volverAdmin: "← Volver a Horas extra",
  nuevoPedido: "Pedir horas extra",
  ocultarFormulario: "Cerrar formulario",
  sinPedidos: "Todavía no cargaste pedidos de horas extra.",
  sinPedidosAdmin: "No hay pedidos para los filtros elegidos.",
  conversacion: "Chat de devoluciones",
  conversacionAyuda: "Usalo para coordinar o dejar devoluciones sobre este pedido.",
  soloLecturaCerrada: "Este pedido fue cancelado o anulado: la conversación quedó de solo lectura.",
  mensajeNuevo: "Mensaje nuevo",
  retroactivaEtiqueta: "Carga retroactiva",
  cruceMedianoche: "Cruza medianoche",
  avisoFaltaRendir: "Pedido aprobado: cuando termines las horas, cargá abajo qué hiciste realmente para dejarlo asentado.",
  avisoPropioAdmin: "Este pedido es tuyo: otro administrador debe aprobarlo, rechazarlo o reabrir la rendición.",
  exportarExcel: "Exportar a Excel",
  sinDatosExportar: "No hay pedidos en este período para exportar.",
};
