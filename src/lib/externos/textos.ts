// Textos visibles de "Consultas a externos" y del portal externo.
// Sin "server-only": los usan también componentes cliente y pruebas en Node.

export const VERSION_AVISO_EXTERNO = "v1";

export const TEXTOS_EXTERNOS = {
  tituloSeccion: "Consultas a externos",
  entidadInterna: "Pensando Salud",
  nuevaConsulta: "Nueva consulta",
  volver: "Volver a consultas",
  volverExterno: "Volver a mis consultas",
  abrirConsulta: "Enviar consulta",
  enviar: "Enviar",
  elegiUna: "Elegí una consulta para ver la conversación",

  // D15: aviso fijo en el chat (externo e interno)
  avisoDatosSalud:
    "Este chat es entre Pensando Salud y la organización externa. Pueden llegar datos de afiliados: cuidá la confidencialidad y no compartas información innecesaria.",
  avisoDatosSaludCorto:
    "Cuidá los datos de afiliados en este chat y en los archivos adjuntos.",

  // Estados y etiquetas
  estadoAbierta: "Abierta",
  estadoFinalizada: "Finalizada",
  abiertaPor: "Abierta por",
  abiertaDesdeExterno: "Iniciada por organización externa",
  abiertaDesdeInterno: "Iniciada por Pensando Salud",
  mensajeNuevo: "Mensajes nuevos",
  supervisorSoloLectura:
    "Estás viendo esta consulta en modo supervisión. Solo quienes tienen asignada esta organización en Usuarios pueden responder, finalizar o reabrir.",
  finalizadaSoloLecturaExterno:
    "Esta consulta está finalizada. Si necesitás retomar el tema, abrí una nueva consulta o pedile a Pensando Salud que la reabra.",
  finalizadaSoloLecturaInterno:
    "Esta consulta está finalizada (solo lectura hasta que se reabra con motivo).",

  // Finalizar y reabrir (D8, D9)
  botonFinalizar: "Finalizar consulta",
  cancelar: "Cancelar",
  confirmarFinalizar: "Confirmar cierre",
  etiquetaExpediente: "Nombre del expediente",
  ayudaExpediente: "Entre 3 y 120 caracteres en una sola línea. El usuario externo no lo ve.",
  etiquetaResumen: "Resumen interno",
  ayudaResumen: "Entre 20 y 4000 caracteres. Queda solo para uso interno de Pensando Salud; el externo no lo ve.",
  bloqueExpediente: "Expediente cerrado",
  cerradaPor: "Finalizada por",

  botonReabrir: "Reabrir consulta",
  confirmarReabrir: "Reabrir con motivo",
  etiquetaMotivoReapertura: "Motivo de reapertura",
  ayudaMotivoReapertura: "Entre 3 y 500 caracteres. Queda en el historial interno; el externo solo ve que se reabrió.",

  // Historial
  historialTitulo: "Historial de movimientos",
  eventoAbierta: "Abierta",
  eventoFinalizada: "Finalizada",
  eventoReabierta: "Reabierta",
  eventoReabiertaPorInterno: "Reabierta por Pensando Salud",

  // Formularios
  etiquetaExterno: "Organización externa",
  elegiExterno: "Elegí una organización",
  etiquetaAsunto: "Asunto",
  ayudaAsunto: "Entre 3 y 120 caracteres, en una línea.",
  etiquetaMensaje: "Mensaje inicial",
  ayudaAdjuntoNueva: "También podés adjuntar una foto (JPG, PNG o WebP) o PDF de hasta 4 MB.",

  // Listas vacías
  vacioExternoTitulo: "Todavía no hay consultas",
  vacioExternoTexto:
    "Cuando vos o alguien de tu organización abra una consulta, o cuando Pensando Salud te escriba, la vas a ver acá.",
  vacioInternoTitulo: "No hay consultas para mostrar",
  vacioInternoTexto:
    "Cuando una organización externa o un responsable del equipo abra una consulta, va a aparecer acá.",

  // Privacidad del usuario externo (D11)
  privacidadTitulo: "Aviso de uso y confidencialidad",
  privacidadCuerpo:
    "Este portal es exclusivo para gestionar consultas entre tu organización y Pensando Salud. Toda consulta, mensaje y archivo adjunto queda registrado con día y hora para seguimiento operativo y auditoría. No se solicita ni registra tu ubicación GPS.",
  privacidadAceptar: "Acepto y quiero continuar",

  // Administración de organizaciones externas
  adminExternosTitulo: "Externos",
  adminExternosAyuda:
    "Organizaciones externas habilitadas para Consultas a externos (por ejemplo, OSFOT).",
  adminExternoNuevo: "Nueva organización externa",
  adminExternoAgregar: "Agregar organización",
  adminExternoRenombrar: "Renombrar",
  adminExternoGuardar: "Guardar",
  adminExternoActivar: "Activar",
  adminExternoDesactivar: "Desactivar",
} as const;

export const ERRORES_EXTERNOS: Record<string, string> = {
  no_autorizado: "No tenés permiso para realizar esta acción.",
  externo_invalido: "Elegí una organización externa válida (2 a 80 caracteres).",
  externo_duplicado: "Ya existe una organización externa con ese nombre.",
  externo_no_encontrado: "No encontramos esa organización externa.",
  externo_inactivo: "Esa organización externa está desactivada.",
  consulta_no_encontrada: "No encontramos esa consulta.",
  consulta_finalizada: "La consulta está finalizada y no admite nuevos mensajes.",
  consulta_ya_finalizada: "La consulta ya fue finalizada.",
  consulta_no_finalizada: "Solo se puede reabrir una consulta finalizada.",
  asunto_invalido: "El asunto debe tener entre 3 y 120 caracteres en una sola línea.",
  texto_vacio: "Escribí un mensaje antes de enviar.",
  texto_largo: "El mensaje no puede superar los 2000 caracteres.",
  nombre_expediente_invalido: "El nombre del expediente debe tener entre 3 y 120 caracteres en una sola línea.",
  resumen_invalido: "El resumen debe tener entre 20 y 4000 caracteres.",
  motivo_invalido: "El motivo de reapertura debe tener entre 3 y 500 caracteres.",
  demasiados_mensajes: "Enviaste demasiados mensajes seguidos. Esperá un rato antes de volver a intentar.",
  adjunto_invalido: "El archivo no es válido. Usá JPG, PNG, WebP o PDF.",
  adjunto_no_encontrado: "No pudimos verificar el archivo subido. Volvé a adjuntarlo.",
  adjunto_usado: "Ese archivo ya fue enviado en otro mensaje.",
  adjunto_grande: "El archivo supera el máximo permitido de 4 MB.",
  version_invalida: "Versión de aviso inválida.",
};

export const ERROR_GENERICO_EXTERNOS = "No se pudo completar la operación. Probá de nuevo.";
