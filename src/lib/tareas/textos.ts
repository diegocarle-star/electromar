// Textos visibles de "Tareas", todos juntos para poder cambiarlos fácil.
// Sin "server-only": los usan también los componentes del navegador.

// En la base el estado se sigue llamando "bloqueada" (no se renombra), pero en
// pantalla es "En espera": lo pone el empleado cuando necesita a un compañero.
// "Bloqueada" en pantalla es otra cosa: la tarea venció y nadie la habilitó
// (eso no se guarda: se calcula).
export type EstadoTarea = "pendiente" | "bloqueada" | "completada" | "anulada";

// Quién habilita las tareas vencidas. El empleado no puede leer quién tiene el
// permiso (no ve perfiles ajenos), así que va escrito acá, una sola vez. Si
// mañana habilita otra persona, se cambia solo esta línea.
export const QUIEN_HABILITA = "Azul";

// Empresa de cada tarea (27/11). En la base va el código; acá, el nombre.
// Sin empresa = "Sin asignar" (null en la base).
export const EMPRESAS = ["pensando", "bienestar", "eminente"] as const;
export type Empresa = (typeof EMPRESAS)[number];
export const NOMBRE_EMPRESA: Record<Empresa, string> = {
  pensando: "Pensando Salud",
  bienestar: "Bienestar Salud",
  eminente: "Eminente Medicinal",
};
export const SIN_EMPRESA = "Sin asignar";
export const nombreEmpresa = (e: Empresa | null) => (e ? NOMBRE_EMPRESA[e] : SIN_EMPRESA);
// Filtro de la lista del admin: una empresa o "sin" (las que no tienen).
export const FILTROS_EMPRESA = [...EMPRESAS, "sin"] as const;
export type FiltroEmpresa = (typeof FILTROS_EMPRESA)[number];

export const NOMBRE_ESTADO: Record<EstadoTarea, string> = {
  pendiente: "Pendiente",
  bloqueada: "En espera",
  completada: "Completada",
  anulada: "Anulada",
};

export const TEXTOS = {
  misTareas: "Mis tareas",
  tareasAsignadas: "Tareas que asigné",
  nombreAdmin: "Tareas",
  bajadaMias: "Lo que te pidieron, ordenado por fecha límite. Las vencidas van primero.",
  bajadaAdmin: "Creá tareas para una o varias personas y seguí cómo van.",

  // Aviso fijo de privacidad (formulario y motivos)
  privacidad: "No escribas datos de afiliados ni de salud: usá solo números de trámite.",

  // Panel personal (arriba de "Mis tareas"): números de la persona, desde siempre.
  panelTitulo: "Tus números",
  panelHechas: "Hechas",
  panelDetalleHechas: (aTiempo: number, tarde: number) => `${aTiempo} a tiempo · ${tarde} tarde`,
  panelEnEspera: "En espera",
  panelDetalleEnEspera: "Esperando a un compañero",
  panelPendientes: "Pendientes",
  panelDetallePendientes: (porVencer: number) =>
    porVencer === 0 ? "Todas con tiempo" : porVencer === 1 ? "1 vence en menos de 24 h" : `${porVencer} vencen en menos de 24 h`,
  panelVencidas: "Vencidas sin hacer",
  panelDetalleVencidas: (n: number, bloqueadas: number) =>
    n === 0 ? "Ninguna, ¡bien!" : bloqueadas > 0 ? `Hablá con ${QUIEN_HABILITA} para que te las habilite` : "Ya pasó la fecha límite",
  panelNota: "Desde que usás el portal. Las anuladas no cuentan; una en espera que ya venció cuenta en las dos.",

  // Lista del empleado
  abiertas: "Para hacer",
  cerradas: "Historial",
  vacioTitulo: "No tenés tareas",
  vacioTexto: "Cuando te asignen una, la vas a ver acá y en las notificaciones del día.",
  sinAbiertas: "No tenés tareas pendientes. ¡Estás al día!",
  vence: (cuando: string) => `Vence ${cuando}`,
  venceEn: (falta: string) => `Vence en ${falta}`,
  vencidaHace: (hace: string) => `Vencida hace ${hace}`,
  completadaEl: (cuando: string) => `Completada ${cuando}`,
  aTiempo: "A tiempo",
  conRetraso: (retraso: string) => `Con ${retraso} de retraso`,
  motivoBloqueo: "En espera porque",
  motivoAnulacion: "Motivo de la anulación",
  ver: "Ver",
  volverMias: "Volver a mis tareas",
  volverAdmin: "Volver a tareas",
  volverAsignadas: "Volver a tareas que asigné",

  // Detalle
  asignadaA: "Asignada a",
  creadaPor: "La creó",
  completadaCuando: "Se completó",
  fechaLimite: "Fecha límite",
  empresa: "Empresa",
  fechaLimiteOriginal: "Fecha límite original",
  nuevaFechaLimite: "Nueva fecha límite",
  descripcion: "Descripción",
  historial: "Historial",

  // Conversación de la tarea (el chat compartido)
  conversacion: "Conversación",
  conversacionAyuda: "Hablá de la tarea con quien la tiene, quien la asignó o los administradores.",
  abrirChat: "Abrir chat",
  mensajeNuevo: "Mensaje nuevo",
  anuladaSoloLectura: "La tarea está anulada: podés leer la conversación, pero ya no se puede escribir.",

  // Vencidas: bloqueadas por plazo y habilitadas
  bloqueadaPlazo: "Bloqueada · venció el plazo",
  habilitada: "Habilitada",
  explicacionPlazo: `Se venció el plazo. Para poder completarla, hablá con ${QUIEN_HABILITA}.`,
  explicacionHabilitada: (cuando: string) =>
    `Te la habilitaron: tenés hasta el ${cuando}. Cuando la completes, va a quedar como completada tarde (contra la fecha original).`,
  nuevaFechaCorta: (cuando: string) => `Nueva fecha: ${cuando}`,

  // Habilitar (quien tiene el permiso)
  habilitar: "Habilitar",
  habilitarTitulo: "Habilitar la tarea vencida",
  ayudaHabilitar:
    "Elegí hasta cuándo tiene para completarla. La fecha original no cambia: si la completa, queda como completada tarde.",
  etiquetaMotivoHabilitar: "¿Qué hablaron?",
  ayudaMotivoHabilitar: "Por ejemplo: “Le faltaba la respuesta de Facturación; ya la tiene”.",
  etiquetaNuevaFecha: "Nueva fecha límite (hora de Argentina)",
  guardarHabilitar: "Habilitar tarea",
  habilitadaOk: "Listo: la tarea quedó habilitada.",
  soloQuienHabilita: "Venció el plazo. La puede habilitar quien tiene el permiso “Puede habilitar tareas vencidas”.",
  noHabilitasLaTuya: "Venció el plazo. Como es tuya, la tiene que habilitar otra persona con el permiso.",
  vencidaSinCambioPlazo: "Como ya venció, no se le cambia el plazo: se habilita con una nueva fecha límite.",

  // Pantalla "Vencidas para habilitar"
  vencidasParaHabilitar: "Vencidas para habilitar",
  bajadaParaHabilitar:
    "Las tareas de los demás que se vencieron. Hasta que las habilites, la persona no puede completarlas.",
  vacioParaHabilitar: "No hay tareas vencidas de otras personas. ¡Todo al día!",
  vencioEl: (cuando: string) => `Venció el ${cuando}`,
  vecesHabilitada: (n: number) => (n === 0 ? "Nunca se habilitó" : n === 1 ? "Ya se habilitó 1 vez" : `Ya se habilitó ${n} veces`),
  habilitadaHastaCorto: (cuando: string) => `Habilitada hasta el ${cuando}`,

  // Acciones del empleado
  estoyTrabado: "Necesito a un compañero",
  yaPuedoSeguir: "Ya puedo seguir",
  marcarCompletada: "Marcar completada",
  confirmarCompletada: "¿La terminaste? Una tarea completada no se puede volver a abrir.",
  siCompletada: "Sí, está completada",
  cancelar: "Cancelar",
  etiquetaMotivoBloqueo: "¿A quién o qué estás esperando?",
  ayudaMotivoBloqueo: "Por ejemplo: “Espero la respuesta de Facturación por el trámite 1234”.",
  guardarBloqueo: "Poner en espera",
  guardando: "Guardando…",

  // Acciones del admin
  nuevaTarea: "Nueva tarea",
  registro: "Registro por persona",
  cambiarPlazo: "Cambiar plazo",
  cambiarEmpresa: "Cambiar empresa",
  etiquetaNuevaEmpresa: "Empresa",
  guardarEmpresa: "Guardar empresa",
  etiquetaNuevoPlazo: "Nueva fecha y hora límite",
  guardarPlazo: "Guardar plazo",
  anular: "Anular tarea",
  etiquetaMotivoAnulacion: "¿Por qué se anula?",
  confirmarAnular: "Anular",
  ayudaAnular: "Una tarea anulada no cuenta en el registro y no se puede volver a abrir.",

  // Formulario de creación
  etiquetaTitulo: "Título",
  etiquetaDescripcion: "Descripción (opcional)",
  etiquetaPersonas: "¿Para quién?",
  ayudaPersonas: "Si elegís a varias personas, se crea una tarea para cada una.",
  etiquetaPlazo: "Fecha y hora límite (hora de Argentina)",
  etiquetaEmpresa: "Empresa",
  ayudaEmpresa: "Si la tarea no es de una empresa en particular, dejá “Sin asignar”.",
  crear: (n: number) => (n > 1 ? `Crear ${n} tareas` : "Crear tarea"),
  creadas: (n: number) => (n === 1 ? "Se creó la tarea." : `Se crearon ${n} tareas.`),
  sinPersonas: "No hay personas activas para asignar.",
  sinPersonasAsignables: "Todavía no tenés personas para asignar. Pedíselo a un administrador.",

  // Filtros y tabla (admin)
  filtroPersona: "Persona",
  filtroEstado: "Estado",
  filtroEmpresa: "Empresa",
  todas: "Todas",
  filtrar: "Filtrar",
  limpiarFiltros: "Sacar filtros",
  sinResultados: "No hay tareas con esos filtros.",
  vacioAdmin: "Todavía no hay tareas. Creá la primera con “Nueva tarea”.",
  vacioAsignadas: "Todavía no asignaste tareas. Creá la primera con “Nueva tarea”.",
  bajadaAsignadas: "Las tareas que les asignaste a otras personas y sus conversaciones.",
  ayudaDetalleAsignada: "Para cambiar el plazo, la empresa o anularla, hablá con un administrador.",
  noSePuedeCargarAsignadas: "No se pudieron cargar las tareas. Probá de nuevo en un rato.",
  columnaTarea: "Tarea",
  columnaPersona: "Persona",
  columnaEstado: "Estado",
  columnaEmpresa: "Empresa",
  columnaVence: "Fecha límite",

  // Registro por persona
  bajadaRegistro: "Cómo viene cada persona con sus tareas. Las anuladas no cuentan en los números.",
  asignadas: "Asignadas",
  completadasATiempo: "Completadas a tiempo",
  completadasTarde: "Completadas tarde",
  vencidasAbiertas: "Vencidas sin completar",
  enEspera: "En espera ahora",
  anuladas: "Anuladas",
  habilitaciones: "Habilitaciones",
  sinTareasPersona: "Sin tareas.",

  // Notificaciones del día
  tarea: "Tarea",
  resumenTarjeta: "Tenés tareas para atender",
  // Vencimientos del día en el inicio (F1 del pedido de Baltazar).
  resumenVencimientos: (hoy: number, vencidas: number) => {
    const deHoy = hoy === 1 ? "1 tarea que vence hoy" : `${hoy} tareas que vencen hoy`;
    const venc = vencidas === 1 ? "1 vencida" : `${vencidas} vencidas`;
    if (hoy > 0 && vencidas > 0) return `Tenés ${deHoy} · ${venc}`;
    if (hoy > 0) return `Tenés ${deHoy}`;
    return vencidas === 1 ? "Tenés 1 tarea vencida" : `Tenés ${vencidas} tareas vencidas`;
  },
  avisoPorVencer: (titulo: string) => titulo,
  avisoVencida: (titulo: string) => `Tarea vencida: ${titulo}`,
  avisoVencidaMia: (titulo: string) => `Venció: hablá con ${QUIEN_HABILITA} · ${titulo}`,
  detalleVencidaMia: (hace: string) => `Bloqueada hace ${hace}. Hasta que te la habiliten, no la podés completar.`,
  avisoHabilitada: (titulo: string) => `Te habilitaron: ${titulo}`,
  detalleHabilitada: (cuando: string) => `Tenés hasta el ${cuando} para completarla`,
  detalleVencidaHabilitada: (persona: string, cuando: string) => `${persona} · habilitada hasta el ${cuando}`,
  avisoParaHabilitar: (titulo: string) => `Para habilitar: ${titulo}`,
  detalleVencidaAdmin: (persona: string, hace: string) => `${persona} · hace ${hace}`,
  avisoTarde: (persona: string, titulo: string) => `${persona} completó ${titulo}`,
  detalleTarde: (retraso: string) => `Con ${retraso} de retraso`,

  // Mensajes nuevos (tarjeta del día)
  mensajesNuevosMias: (n: number) =>
    n === 1 ? "Tenés 1 mensaje nuevo en tus tareas" : `Tenés ${n} mensajes nuevos en tus tareas`,
  mensajesNuevosAdmin: (n: number) =>
    n === 1 ? "1 tarea con mensajes nuevos" : `${n} tareas con mensajes nuevos`,
  mensajesNuevosAsignadas: (n: number) =>
    n === 1 ? "1 tarea que asignaste con mensajes nuevos" : `${n} tareas que asignaste con mensajes nuevos`,
  verTareasAsignadas: "Ver las tareas que asigné",
  verMisTareas: "Ver mis tareas",
  verTareas: "Ver las tareas",

  // Aviso en vivo y sonido al asignar una tarea nueva
  avisoTareaNueva: "Tenés una tarea nueva",
  verTareaNueva: "Ver tarea",
  cerrarAvisoTareaNueva: "Cerrar aviso",
  avisosCuentaTitulo: "Avisos",
  sonidoAvisosTitulo: "Sonido de avisos",
  sonidoAvisosBajada: "Suena un aviso corto cuando te asignan una tarea nueva con el portal abierto.",
  sonidoActivado: "Activado",
  sonidoSilenciado: "Silenciado",

  // Historial
  evento: {
    creada: "Creada",
    // En la base el evento se sigue llamando "bloqueada"/"desbloqueada"; en
    // pantalla es la espera del empleado (no confundir con "venció el plazo").
    bloqueada: "Puesta en espera",
    desbloqueada: "Sacada de espera",
    completada: "Completada",
    plazo_cambiado: "Plazo cambiado",
    anulada: "Anulada",
    habilitada: "Habilitada con nueva fecha límite",
    empresa_cambiada: "Empresa cambiada",
  } as Record<string, string>,
  empresaDeA: (de: string, a: string) => `De ${de} a ${a}`,
  plazoDeA: (de: string, a: string) => `De ${de} a ${a}`,
  plazoInicial: (a: string) => `Fecha límite: ${a}`,
  por: (quien: string) => `por ${quien}`,
} as const;

// Filtro de estado de la lista del admin. "vencida" no es un estado
// guardado: se calcula (abierta y con la fecha límite pasada).
export const FILTROS_ESTADO = ["pendiente", "bloqueada", "vencida", "completada", "anulada"] as const;
export type FiltroEstado = (typeof FILTROS_ESTADO)[number];
export const NOMBRE_FILTRO: Record<FiltroEstado, string> = {
  pendiente: "Pendientes",
  bloqueada: "En espera",
  vencida: "Vencidas",
  completada: "Completadas",
  anulada: "Anuladas",
};

export const ERROR_GENERICO = "No se pudo guardar. Probá de nuevo en un rato.";

// Un texto por cada código de error de la base (raise exception '...').
export const ERRORES_TAREAS: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  asignado_no_permitido: "Solo podés asignarle tareas a las personas que te habilitó un administrador.",
  titulo_invalido: "El título tiene que tener entre 3 y 120 caracteres, en una sola línea.",
  descripcion_larga: "La descripción es muy larga (máximo 1000 caracteres).",
  asignados_invalidos: "Elegí al menos una persona (activa).",
  plazo_pasado: "La fecha límite tiene que ser más adelante que ahora.",
  plazo_igual: "Esa ya es la fecha límite de la tarea.",
  tarea_no_encontrada: "No encontramos esa tarea.",
  estado_invalido: "Ese cambio no existe.",
  solo_admin: "Eso lo puede hacer solo un administrador.",
  solo_asignado: "Eso lo puede hacer solo la persona que tiene la tarea.",
  transicion_invalida: "La tarea ya cambió de estado. Recargá la página.",
  motivo_obligatorio: "Contá el motivo.",
  motivo_largo: "El motivo es muy largo (máximo 500 caracteres).",
  // Vencidas (27/11)
  tarea_vencida: `Se venció el plazo. Para poder seguir, hablá con ${QUIEN_HABILITA}.`,
  tarea_vencida_usar_habilitar: "Como ya venció, no se le cambia el plazo: se habilita con una nueva fecha límite.",
  tarea_no_vencida: "Esa tarea todavía no venció: no hace falta habilitarla.",
  solo_habilitador: "Eso lo puede hacer solo quien tiene el permiso de habilitar tareas vencidas.",
  no_habilitas_la_tuya: "No podés habilitar una tarea tuya: la tiene que habilitar otra persona.",
  // Empresa (27/11)
  empresa_invalida: "Elegí una de las empresas de la lista.",
  empresa_igual: "La tarea ya es de esa empresa.",
  // Chat de la tarea
  // Adjuntos (F4 de Baltazar)
  adjunto_invalido: "Ese archivo no se puede adjuntar acá. Probá subirlo de nuevo.",
  adjunto_no_encontrado: "No encontramos el archivo subido. Probá adjuntarlo de nuevo.",
  adjunto_usado: "Ese archivo ya se mandó. Adjuntalo de nuevo si querés mandarlo otra vez.",
  adjunto_grande: "El archivo pesa más de 4 MB.",
  tarea_anulada: "La tarea está anulada: ya no se puede escribir.",
  demasiados_mensajes: "Escribiste muchos mensajes seguidos. Esperá un rato y probá de nuevo.",
  texto_vacio: "Escribí un mensaje antes de enviar.",
  texto_largo: "El mensaje es muy largo: el máximo es 2000 caracteres.",
};

// Preferencia en este navegador para silenciar el sonido de tarea nueva.
export const CLAVE_SONIDO_AVISOS = "portal:avisos:sonido";
