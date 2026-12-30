// Textos visibles y errores traducidos de Inasistencias. Sin "server-only".
import type { EstadoInasistencia, Motivo, TipoEventoInasistencia } from "./tipos";

export const ERROR_GENERICO_INASISTENCIAS = "No pudimos completar la acción. Probá de nuevo.";

// Un texto por cada código que devuelve la base (migración 20261223120000).
export const ERRORES_INASISTENCIAS: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  persona_invalida: "No encontramos a esa persona o ya no está activa.",
  fechas_invalidas:
    "Las fechas no son válidas: pueden empezar hasta 30 días atrás, terminar dentro de un año y abarcar hasta 60 días.",
  fechas_superpuestas: "Ya hay un aviso de inasistencia que cubre alguno de esos días.",
  motivo_invalido: "Elegí un motivo de la lista.",
  comentario_largo: "El comentario es muy largo (máximo 500 caracteres).",
  comentario_obligatorio: 'Con el motivo "Otro" contanos qué pasó en el comentario (al menos 3 letras).',
  archivos_invalidos: "Alguno de los archivos no tiene un formato válido. Subí fotos (JPG, PNG, WebP) o PDF.",
  demasiados_archivos: "Podés subir hasta 5 archivos por aviso.",
  archivo_no_encontrado: "No encontramos un archivo que subiste. Volvé a subirlo.",
  archivo_usado: "Uno de los archivos ya estaba cargado en otro aviso.",
  archivo_grande: "Algún archivo supera el límite de 4 MB.",
  inasistencia_no_encontrada: "No encontramos ese aviso de inasistencia.",
  transicion_invalida: "Este aviso ya cambió de estado y no admite esta acción.",
  estado_invalido: "Esa decisión no es válida.",
  motivo_largo: "El motivo es muy largo (máximo 500 caracteres).",
  motivo_obligatorio: "Contá el motivo.",
  no_resolves_la_tuya: "No podés resolver ni pedir certificado de tu propia inasistencia: debe hacerlo otro administrador.",
};

const CODIGOS = Object.keys(ERRORES_INASISTENCIAS);

// Busca el código de la base dentro del mensaje de error y devuelve su texto.
export function textoDeErrorInasistencia(mensaje: string): string {
  const codigo = CODIGOS.find((c) => mensaje.includes(c));
  return codigo ? ERRORES_INASISTENCIAS[codigo] : ERROR_GENERICO_INASISTENCIAS;
}

export const esErrorConocidoInasistencia = (mensaje: string): boolean => CODIGOS.some((c) => mensaje.includes(c));

export const NOMBRE_MOTIVO: Record<Motivo, string> = {
  enfermedad: "Enfermedad",
  turno_medico: "Turno o estudio médico",
  familiar_enfermo: "Familiar enfermo",
  examen: "Examen",
  tramite: "Trámite",
  mudanza: "Mudanza",
  fallecimiento_familiar: "Fallecimiento de un familiar",
  otro: "Otro",
};

export const NOMBRE_ESTADO: Record<EstadoInasistencia, string> = {
  avisada: "Avisada",
  justificada: "Justificada",
  no_justificada: "No justificada",
  cancelada: "Cancelada",
};

export const NOMBRE_EVENTO: Record<TipoEventoInasistencia, string> = {
  avisada: "Aviso cargado",
  certificado_agregado: "Certificado agregado",
  certificado_pedido: "Certificado pedido",
  justificada: "Marcada como justificada",
  no_justificada: "Marcada como no justificada",
  cancelada: "Cancelada",
};

// Ausencias con aviso de inasistencia y vacaciones, aparte de las ausencias (reportes y Mi jornada).
// Quien no tiene ninguna no ve nada: devuelven "" si no hay qué mostrar.
export const TEXTOS_AUSENCIAS_APARTE = {
  justificadas: (n: number) => (n === 1 ? "1 justificada" : `${n} justificadas`),
  avisadas: (n: number) => (n === 1 ? "1 avisada" : `${n} avisadas`),
  vacaciones: (n: number) => `${n} de vacaciones`,
  // "Aparte: 2 justificadas · 1 avisada · 2 de vacaciones"
  linea: (justificadas: number, avisadas: number, vacaciones = 0): string => {
    const partes = [
      justificadas > 0 ? TEXTOS_AUSENCIAS_APARTE.justificadas(justificadas) : "",
      avisadas > 0 ? TEXTOS_AUSENCIAS_APARTE.avisadas(avisadas) : "",
      vacaciones > 0 ? TEXTOS_AUSENCIAS_APARTE.vacaciones(vacaciones) : "",
    ].filter(Boolean);
    return partes.length > 0 ? `Aparte: ${partes.join(" · ")}` : "";
  },
} as const;

// Cómo se ve el día en Presencia cuando lo cubre un aviso.
export const ETIQUETA_DIA_CUBIERTO = {
  aviso: "Avisó",
  justificada: "Ausencia justificada",
  no_justificada: "Ausencia no justificada",
  vacaciones: "Vacaciones",
} as const;

// Textos de las pantallas (empleado y administración).
export const TEXTOS_INASISTENCIAS = {
  tab: "Inasistencias",
  tituloPestana: "Inasistencia",
  tituloMias: "Mis inasistencias",
  bajadaMias: "Avisá cuando no puedas venir o pedí permiso para salir unas horas.",
  nuevoAviso: "Avisar una inasistencia",
  privacidad: "Los motivos y certificados los ven solo vos y los administradores.",
  // La de "Mis inasistencias", donde además de certificados hay comprobantes.
  privacidadMias: "Los motivos y los archivos los ven solo vos y los administradores.",
  sinAvisos: "Todavía no avisaste ninguna inasistencia.",
  volverMias: "← Volver a mis inasistencias",
  volverAdmin: "← Volver a Inasistencias",
  desde: "Desde",
  hasta: "Hasta",
  motivo: "Motivo",
  elegiMotivo: "Elegí un motivo",
  comentario: "Comentario",
  comentarioObligatorio: "Comentario (obligatorio con el motivo “Otro”)",
  comentarioOpcional: "Comentario (opcional)",
  certificado: "Certificado",
  certificadoAyuda: "Podés subir el certificado ahora o más tarde.",
  archivosTitulo: "Certificado (foto o PDF)",
  archivosAyuda: "De 1 a 5 archivos (JPG, PNG, WebP o PDF, hasta 4 MB cada uno).",
  enviar: "Enviar aviso",
  enviando: "Enviando…",
  subiendo: "Subiendo archivos…",
  sinArchivosElegidos: "Elegí al menos un archivo.",
  guardando: "Guardando…",
  errorSubida: "No se pudo subir uno de los archivos. Lo que escribiste no se perdió: probá de nuevo.",
  errorEnvio: "No se pudo enviar. Lo que escribiste no se perdió: probá de nuevo.",
  sesionVencida: "Tu sesión venció. Abrí el portal en otra pestaña, entrá y volvé a tocar el botón. Lo que escribiste no se perdió.",
  fechas: "Fechas",
  dias: (n: number) => (n === 1 ? "1 día" : `${n} días`),
  estado: "Estado",
  datos: "Datos del aviso",
  cargadaPor: "Cargada por",
  resueltaPor: "Resuelta por",
  motivoDecision: "Motivo de la decisión",
  archivos: "Archivos",
  sinArchivos: "Todavía no hay certificado.",
  abrirArchivo: "Abrir",
  historial: "Historial",
  pedidoTitulo: "Te pidieron el certificado",
  pedidoDetalle: "Subilo para que los administradores puedan resolver el aviso.",
  agregarCertificado: "Agregar certificado",
  subirCertificado: "Subir certificado",
  cancelarAviso: "Cancelar el aviso",
  confirmarCancelar: "¿Cancelás este aviso? Dejás de avisar la inasistencia.",
  siCancelar: "Sí, cancelar el aviso",
  noCancelar: "No, volver",
  cancelar: "Cancelar",
  // Administración
  tituloAdmin: "Inasistencias",
  bajadaAdmin: "Avisos de inasistencia del equipo: justificalos, pedí el certificado o cargá uno por otra persona.",
  cargarPorOtra: "Cargar inasistencia por otra persona",
  registro: "Registro por persona",
  persona: "Persona",
  todas: "Todas",
  todos: "Todos",
  mes: "Mes",
  filtrar: "Filtrar",
  limpiarFiltros: "Limpiar filtros",
  sinResultados: "No hay avisos con estos filtros.",
  sinAvisosAdmin: "Todavía no hay avisos de inasistencia.",
  certSi: "Sí",
  certNo: "No",
  certPedido: "Pedido",
  verDetalle: "Ver",
  justificar: "Justificar",
  noJustificar: "No justificar",
  pedirCertificado: "Pedir certificado",
  cambiarDecision: "Cambiar la decisión",
  cancelarAdmin: "Cancelar el aviso",
  motivoObligatorio: "Motivo (obligatorio)",
  motivoOpcional: "Motivo (opcional)",
  confirmarJustificar: "¿Marcás este aviso como justificada?",
  confirmarPedir: "¿Le pedís el certificado a esta persona? Le va a llegar un aviso.",
  confirmar: "Confirmar",
  propiaResolver: "La tiene que resolver otro administrador.",
  tituloNueva: "Cargar una inasistencia por otra persona",
  bajadaNueva: "Para cuando avisan por teléfono o por otro medio.",
  personaCarga: "¿De quién es la inasistencia?",
  elegiPersona: "Elegí a la persona",
  sinPersonas: "No hay otras personas activas para cargarles un aviso.",
  paraTuAviso: "Para avisar una inasistencia propia usá Mi jornada.",
  tituloRegistro: "Registro de inasistencias",
  bajadaRegistro: "Días corridos de cada persona dentro del mes elegido. Las canceladas no cuentan.",
  colAvisados: "Avisadas (sin resolver)",
  colJustificados: "Justificadas",
  colNoJustificados: "No justificadas",
  colTotal: "Total",
  sinRegistro: "Nadie avisó inasistencias en este mes.",
  inasistenciasDe: (nombre: string) => `Inasistencia de ${nombre}`,
  ok: "Listo.",
  sinNombre: "Sin nombre",
  ariaFiltrar: "Filtrar inasistencias",
  ariaMes: "Elegir el mes",
  ariaAcciones: "Acciones",
  captionLista: "Avisos de inasistencia, los pendientes primero",
  captionRegistro: "Días de inasistencia por persona en el mes elegido",
  verDetalleDe: (nombre: string, rango: string) => `Ver el aviso de ${nombre} del ${rango}`,
  abrirNueva: (nombre: string) => `Abrir ${nombre} (se abre en una pestaña nueva)`,
  confirmarCambio: (estado: string) => `Vas a pasar el aviso a “${estado}”.`,
  resultadoOk: "Listo, el cambio quedó guardado.",
  mostrarCertificado: "Agregar un certificado",
  ocultarCertificado: "Ocultar",
  // "Notificaciones del día" (la campana): nunca llevan motivo ni comentario.
  campana: {
    tipoEnVoz: "Inasistencias",
    porResolver: (n: number) => (n === 1 ? "1 aviso de inasistencia por resolver" : `${n} avisos de inasistencia por resolver`),
    irAInasistencias: "Ir a Inasistencias",
    justificada: "Tu inasistencia fue justificada",
    noJustificada: "Tu inasistencia fue marcada como no justificada",
    certificadoPedido: "Te pidieron el certificado de tu inasistencia",
    verAviso: "Abrí el aviso para ver más",
  },
  errorCarga: "No se pudieron cargar las inasistencias. Probá de nuevo en un rato.",
} as const;
