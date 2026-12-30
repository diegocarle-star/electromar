// Textos visibles de "Consultas", todos juntos para poder cambiarlos fácil.
// Sin "server-only": los usan también los componentes del navegador.

export const TEXTOS = {
  nombre: "Consultas",
  misConsultas: "Mis consultas",
  nuevaConsulta: "Nueva consulta",
  volver: "Volver a mis consultas",

  // Línea al pie del inicio (decisión 1 del rediseño: enlace en vez del formulario)
  lineaInicio: "¿Te falta una herramienta o algo no anda?",
  lineaInicioDetalle: "Escribile a Sistemas.",
  escribirConsulta: "Escribir una consulta",

  // Tarjeta al pie del menú lateral
  ayudaTitulo: "¿Necesitás ayuda?",
  ayudaDetalle: "Escribile a Sistemas desde una consulta.",

  // Formulario para abrir una consulta ("Nueva consulta")
  bajadaFormulario: "Si una herramienta falla, tenés una duda o necesitás algo nuevo, contanos acá. Te respondemos en el portal.",
  etiquetaHerramienta: "¿Con qué herramienta?",
  ningunaHerramienta: "Ninguna en particular",
  etiquetaPrimerMensaje: "¿Qué necesitás?",
  ayudaPrimerMensaje: "Contá qué estabas haciendo y qué viste.",
  enviarConsulta: "Enviar consulta",

  // Aviso fijo arriba de cada cuadro de texto
  aviso: "Esta consulta la leen los administradores del portal. No escribas datos de afiliados ni de sueldos.",

  // Lista "Mis consultas"
  vacioTitulo: "Todavía no hiciste consultas",
  vacioTexto:
    "Si una herramienta del portal falla, tenés una duda o necesitás algo nuevo, escribinos desde acá. Te respondemos en el mismo lugar y ves toda la conversación.",
  respuestaNueva: "Respuesta nueva",
  sinHerramienta: "Sin herramienta",
  elegiUna: "Elegí una consulta o escribí una nueva",
  elegiUnaAdmin: "Elegí una consulta para responder",
  sinLeer: "Sin leer",
  verFicha: "Ver ficha",
  ocultarFicha: "Ocultar ficha",

  // Chat
  resuelta: "Esta consulta está resuelta. Si escribís, se vuelve a abrir.",
  enviando: "Enviando…",
  usuarioBorrado: "Usuario borrado",
  administracion: "Administración",

  // Panel de admins
  adminVolver: "Volver a consultas",
  adminVacioEsperan: "No hay consultas que esperen respuesta",
  adminVacio: "No hay consultas para mostrar",
  adminVacioTexto: "Cuando alguien escriba desde el inicio del portal, la consulta aparece acá.",
  esperaRespuesta: "Espera respuesta",
  errorEstado: "No se pudo cambiar el estado de la consulta. Probá de nuevo.",
  ultimoCambio: "Último cambio de estado",
  area: "Área",
  sinArea: "Sin área asignada",
  herramienta: "Herramienta",
} as const;

export const FILTROS_ADMIN_TEXTO = {
  esperan: "Esperan respuesta",
  en_curso: "En curso",
  resueltas: "Resueltas",
  todas: "Todas",
} as const;

export const cantidadMensajes = (n: number) => (n === 1 ? "1 mensaje" : `${n} mensajes`);

export const NOMBRE_ESTADO_CONSULTA = {
  abierto: "Abierta",
  en_curso: "En curso",
  resuelto: "Resuelta",
} as const;

// Lo que ve la persona según el código de error que devuelve la base.
export const ERRORES_CONSULTA: Record<string, string> = {
  // Adjuntos (F4 de Baltazar)
  adjunto_invalido: "Ese archivo no se puede adjuntar acá. Probá subirlo de nuevo.",
  adjunto_no_encontrado: "No encontramos el archivo subido. Probá adjuntarlo de nuevo.",
  adjunto_usado: "Ese archivo ya se mandó. Adjuntalo de nuevo si querés mandarlo otra vez.",
  adjunto_grande: "El archivo pesa más de 4 MB.",
  no_autorizado: "Tu cuenta no está habilitada para hacer consultas.",
  consulta_no_encontrada: "No encontramos esa consulta. Recargá la página.",
  texto_corto: "Contanos un poco más (mínimo 5 caracteres).",
  texto_vacio: "Escribí un mensaje antes de enviar.",
  texto_largo: "El mensaje es muy largo: el máximo es 2000 caracteres.",
  herramienta_invalida: "Esa herramienta no está disponible. Elegí otra o “Ninguna en particular”.",
  demasiados_mensajes: "Mandaste muchos mensajes seguidos. Probá de nuevo en un rato.",
};

export const ERROR_GENERICO = "No se pudo enviar. Probá de nuevo en un rato.";
