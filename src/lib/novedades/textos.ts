// Textos visibles de Novedades, todos juntos para poder cambiarlos fácil.
// Sin "server-only": los usan también los componentes del navegador.

export const TEXTOS = {
  nombre: "Novedades",

  // Recuadro "Hoy" del inicio
  hoy: "Hoy",
  fechaActual: "Fecha actual",
  notificacionesHoy: (n: number) => (n === 1 ? "Notificación de hoy" : "Notificaciones de hoy"),
  haySinLeer: "Tenés novedades sin leer",
  alDia: "Estás al día",
  ultimas: "Últimas novedades",
  verTodasCorto: "Ver todas",
  cumpleHoy: (nombre: string) => `Hoy cumple ${nombre}`,
  cumplePropio: (nombre: string) => `¡Feliz cumpleaños, ${nombre}!`,
  detalleCumplePropio: "Que tengas un lindo día. De parte de todo el equipo.",
  sinNovedades: "Hoy no hay novedades.",
  // Leídas (27/11): una notificación leída sale de la tarjeta y de la campana.
  marcarLeida: "Marcar leída",
  marcarTodas: "Marcar todas como leídas",
  marcando: "Guardando…",
  errorMarcarLeida: "No se pudo marcar como leída. Probá de nuevo en un rato.",

  // "Mi cumpleaños" en Mi cuenta (27/11)
  miCumpleTitulo: "Mi cumpleaños",
  miCumpleAyuda: "Tus compañeros lo van a ver en las notificaciones del día de tu cumpleaños. No guardamos el año.",
  miCumpleSinCargar: "Todavía no cargaste tu cumpleaños.",
  miCumpleCargado: (fecha: string) => `Tu cumpleaños: ${fecha}.`,
  miCumpleGuardar: "Guardar",
  miCumpleQuitar: "Quitar mi cumpleaños",
  miCumpleGuardado: "Guardado.",
  miCumpleQuitado: "Listo: ya no aparece tu cumpleaños.",
  errorMiCumple: "No se pudo guardar. Probá de nuevo en un rato.",
  verMas: "Ver más",
  leer: "Leer",
  nuevo: "Nuevo",
  confirmaLectura: "Confirmá que lo leíste",
  respuestasNuevas: (n: number) =>
    n === 1 ? "Tenés 1 respuesta nueva en tus consultas" : `Tenés ${n} respuestas nuevas en tus consultas`,
  verConsultas: "Ver mis consultas",
  verTodas: "Ver todas las novedades",
  administrar: "Administrar novedades",
  noSePudo: "No se pudo cargar todo. Probá recargar la página.",
  efemeride: "Efeméride",
  cumpleanos: "Cumpleaños",
  comunicado: "Comunicado",

  // /novedades
  bajada: "Comunicados oficiales, efemérides de salud y cumpleaños del equipo.",
  comunicados: "Comunicados",
  sinComunicados: "Todavía no hay comunicados.",
  sinLeer: "Sin leer",
  leido: "Leído",
  proximasEfemerides: "Efemérides de los próximos 30 días",
  sinEfemerides: "No hay efemérides en los próximos 30 días.",
  proximosCumples: "Cumpleaños de los próximos 30 días",
  sinCumples: "No hay cumpleaños en los próximos 30 días.",
  publicado: "Publicado",

  // /novedades/[id]
  volver: "Volver a novedades",
  pideConfirmacion: "Este comunicado pide que confirmes que lo leíste.",
  botonConfirmar: "Leí este comunicado",
  confirmando: "Guardando…",
  confirmado: (fecha: string) => `Confirmaste la lectura el ${fecha}.`,
  enlace: "Abrir el enlace",
  errorConfirmar: "No se pudo guardar. Probá de nuevo en un rato.",

  // Administración
  adminTitulo: "Administrar novedades",
  adminBajada: "Comunicados oficiales, efemérides de salud y cumpleaños. Lo que publiques acá lo ven todos los usuarios activos.",
  pestanas: { comunicados: "Comunicados", efemerides: "Efemérides", cumpleanos: "Cumpleaños" },
  nuevoComunicado: "Nuevo comunicado",
  // Importantes y pendientes de confirmar (F2 de Baltazar)
  importante: "Importante",
  pendientes: "Faltan confirmar",
  pendientesTitulo: "Quién falta confirmar",
  pendientesBajada: "Cada persona activa con los comunicados publicados que piden confirmación y todavía no confirmó.",
  pendientesNinguno: "No hay comunicados publicados que pidan confirmación.",
  pendientesAlDia: "Confirmó todo",
  pendientesFaltan: (n: number) => (n === 1 ? "Le falta 1" : `Le faltan ${n}`),
  pendientesResumen: (personas: number, comunicados: number) =>
    `${personas === 1 ? "1 persona tiene" : `${personas} personas tienen`} algo sin confirmar · ${comunicados === 1 ? "1 comunicado pide" : `${comunicados} comunicados piden`} confirmación`,
  abrir: "Abrir",
  lecturas: (leyeron: number, total: number) => `${leyeron} de ${total}`,
  avisoCumples:
    "Cargá el cumpleaños de una persona solo si ella dio el OK. Se guarda el día y el mes, nunca el año, y en el portal se muestra su nombre.",
  avisoPublicado:
    "Un comunicado publicado no se puede editar: es comunicación oficial y la gente pudo haber confirmado que leyó ese texto. Para corregirlo, archivalo y publicá uno nuevo.",
} as const;

export const NOMBRE_ESTADO_COMUNICADO = {
  borrador: "Borrador",
  publicado: "Publicado",
  archivado: "Archivado",
} as const;

// Lo que ve el admin según el código de error que devuelve la base.
export const ERRORES_NOVEDADES: Record<string, string> = {
  comunicado_publicado_no_se_edita: "Ese comunicado ya está publicado y no se puede editar. Recargá la página.",
  transicion_invalida: "Ese cambio de estado no se puede hacer. Recargá la página.",
  estado_invalido: "Un comunicado nuevo empieza siempre como borrador.",
};

export const ERROR_GENERICO = "No se pudo guardar. Revisá los datos y probá de nuevo.";
