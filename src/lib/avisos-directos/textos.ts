// Textos visibles y errores traducidos de Avisos directos. Sin "server-only".
import type { EstadoVisible, TemaAviso, TipoAviso, TipoEventoAviso } from "./tipos";

export const ERROR_GENERICO_AVISOS_DIRECTOS = "No pudimos completar la acción. Probá de nuevo.";

// Un texto por cada código que devuelve la base (migraciones 20261227120000 y 20261231130000).
export const ERRORES_AVISOS_DIRECTOS: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  aviso_no_encontrado: "No encontramos ese aviso.",
  destinatario_invalido: "No podés mandarle avisos a esa persona.",
  tema_invalido: "Elegí un tema de la lista.",
  tipo_invalido: "Elegí el tipo de aviso.",
  titulo_invalido: "El título tiene que tener entre 3 y 120 caracteres.",
  detalle_invalido: "Escribí el detalle (hasta 4000 caracteres).",
  archivos_invalidos: "Alguno de los archivos no tiene un formato válido. Subí fotos (JPG, PNG, WebP) o PDF.",
  demasiados_archivos: "Son demasiados archivos: hasta 5 en un aviso y 1 por respuesta.",
  archivo_no_encontrado: "No encontramos un archivo que subiste. Volvé a subirlo.",
  archivo_usado: "Uno de los archivos ya estaba cargado.",
  archivo_grande: "Algún archivo supera el límite de 4 MB.",
  transicion_invalida: "Este aviso ya cambió de estado y no admite esta acción.",
  decision_invalida: "Esa decisión no es válida.",
  motivo_obligatorio: "Contá el motivo.",
  motivo_largo: "El motivo es muy largo (máximo 500 caracteres).",
  respuesta_vacia: "Escribí una respuesta o adjuntá un archivo.",
  respuesta_larga: "La respuesta es muy larga (máximo 2000 caracteres).",
  filtro_invalido: "Revisá los filtros de la búsqueda.",
  historial_no_se_modifica: "Lo ya enviado no se puede cambiar.",
};

const CODIGOS = Object.keys(ERRORES_AVISOS_DIRECTOS);

export const esErrorConocidoAvisoDirecto = (mensaje: string): boolean => CODIGOS.some((c) => mensaje.includes(c));

// Busca el código de la base dentro del mensaje de error y devuelve su texto.
export function textoDeErrorAvisoDirecto(mensaje: string): string {
  const codigo = CODIGOS.find((c) => mensaje.includes(c));
  return codigo ? ERRORES_AVISOS_DIRECTOS[codigo] : ERROR_GENERICO_AVISOS_DIRECTOS;
}

export const NOMBRE_TEMA: Record<TemaAviso, string> = {
  general: "Tema general",
  afiliado: "Caso de afiliado",
  plata: "Plata o compras",
  tarea_vencida: "Tarea vencida",
};

// Las secciones, y cada tipo en singular.
export const NOMBRE_SECCION: Record<TipoAviso, string> = {
  avance: "Avances",
  alerta: "Bloqueos y alertas",
  decision: "Decisiones requeridas",
};
export const AYUDA_SECCION: Record<TipoAviso, string> = {
  avance: "Cómo viene lo que está en marcha.",
  alerta: "Lo que está trabado o necesita atención.",
  decision: "Lo que espera un sí o un no.",
};
export const NOMBRE_TIPO: Record<TipoAviso, string> = {
  avance: "Avance",
  alerta: "Bloqueo o alerta",
  decision: "Decisión requerida",
};
export const AYUDA_TIPO: Record<TipoAviso, string> = {
  avance: "Para contar cómo viene algo. No pide nada.",
  alerta: "Para algo trabado o que hay que saber ya.",
  decision: "La otra persona lo aprueba o lo rechaza.",
};
export const EJEMPLO_DETALLE: Record<TipoAviso, string> = {
  avance: "¿Qué se avanzó y qué sigue?",
  alerta: "¿Qué está trabado y qué hace falta para destrabarlo?",
  decision: "¿Qué hay que decidir? Contá las opciones y tu recomendación.",
};
export const BOTON_ENVIAR: Record<TipoAviso, string> = {
  avance: "Enviar avance",
  alerta: "Enviar alerta",
  decision: "Pedir decisión",
};

export const NOMBRE_ESTADO_VISIBLE: Record<EstadoVisible, string> = {
  sin_ver: "Sin ver",
  visto: "Visto",
  espera_decision: "Espera decisión",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  anulado: "Anulado",
};

export const NOMBRE_EVENTO_AVISO: Record<TipoEventoAviso, string> = {
  creado: "Enviado",
  visto: "Visto",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  anulado: "Anulado",
};

// Textos de las pantallas.
export const TEXTOS_AVISOS_DIRECTOS = {
  titulo: "Avisos directos",
  bajada: "Avisos entre dos personas. Los ven solo quien manda y quien recibe.",
  nuevo: "Nuevo aviso",
  volver: "Volver a los avisos",
  sesionVencida: "Se cerró tu sesión. Entrá de nuevo en otra pestaña y volvé a intentar: lo escrito sigue acá.",
  errorEnvio: "No pudimos confirmar si se envió. Antes de reintentar, revisalo en otra pestaña.",
  errorSubida: "No pudimos subir un archivo. Probá de nuevo.",
  enviando: "Enviando…",
  // Nuevo
  para: "Para",
  elegiPersona: "Elegí a quién avisar",
  tema: "Tema",
  tituloCampo: "Título",
  detalle: "Detalle",
  tipo: "¿Qué tipo de aviso es?",
  cerrarNuevo: "Cerrar aviso nuevo",
  descartar: "¿Descartar este aviso? Lo que escribiste no se guarda.",
  siDescartar: "Sí, descartar",
  seguir: "Seguir escribiendo",
  confidencial: "Si el afiliado es confidencial, usá su código y no su nombre.",
  enviar: "Enviar aviso",
  cancelar: "Cancelar",
  archivos: "Archivos (opcional)",
  ayudaArchivosAviso: "Hasta 5 fotos (JPG, PNG, WebP) o PDF, de 4 MB cada uno.",
  ayudaArchivosRespuesta: "Una foto (JPG, PNG, WebP) o un PDF, de hasta 4 MB.",
  topeArchivosAviso: "Podés adjuntar hasta 5 archivos.",
  topeArchivosRespuesta: "Podés adjuntar 1 archivo por respuesta.",
  preparando: "Revisando el archivo…",
  archivoIlegible: "No pudimos leer el archivo. Probá elegirlo de nuevo.",
  // Histórico
  secciones: "Secciones",
  alDia: "Al día",
  porDecidir: (n: number) => `${n} por decidir`,
  porAtenderN: (n: number) => `${n} por atender`,
  enEsperaN: (n: number) => `${n} en espera`,
  enTotal: (n: number) => `${n} en total`,
  todosLosAvisos: "Todos los avisos",
  verTodos: "Ver todos",
  botonFiltros: (puestos: boolean) => (puestos ? "Buscar y filtrar (con filtros)" : "Buscar y filtrar"),
  filtros: "Filtros",
  conFiltros: (n: number) => `Filtros (${n})`,
  todosLosTemas: "Todos",
  estado: "Estado",
  todosLosEstados: "Todos",
  desde: "Desde",
  hasta: "Hasta",
  buscar: "Buscar",
  textoAyuda: "Buscar en título, detalle y respuestas",
  limpiar: "Limpiar filtros",
  buscando: "Buscando…",
  cantidad: (n: number) => (n === 1 ? "1 aviso" : `${n} avisos`),
  porAtender: "Por atender",
  enEspera: "En espera",
  anteriores: "Anteriores",
  respuestas: (n: number) => (n === 1 ? "1 respuesta" : `${n} respuestas`),
  sinAvisos: "Todavía no hay avisos.",
  sinResultados: "No hay avisos con esa búsqueda.",
  de: (nombre: string) => `De ${nombre}`,
  a: (nombre: string) => `Para ${nombre}`,
  paginacion: "Páginas de avisos",
  anterior: "Anterior",
  siguiente: "Siguiente",
  pagina: (pagina: number, paginas: number) => `Página ${pagina} de ${paginas}`,
  // Detalle
  elegiAviso: "Elegí un aviso",
  elegiAvisoAyuda: "Se abre acá, al lado de la lista.",
  rotuloVisto: "Visto",
  sinVer: "Todavía no",
  motivoRechazo: "Motivo del rechazo",
  motivoAnulacion: "Motivo de la anulación",
  archivosDelAviso: "Archivos",
  abrir: "Abrir",
  descargar: "Descargar",
  abrirNueva: (nombre: string) => `Abrir ${nombre} en otra pestaña`,
  descargarArchivo: (nombre: string) => `Descargar ${nombre}`,
  conversacion: "Conversación",
  sinMensajes: "Todavía no hay respuestas.",
  tuRespuesta: "Tu respuesta",
  responder: "Responder",
  historial: "Historial",
  // Acciones
  acciones: "Acciones",
  pideTuDecision: "Necesita tu decisión",
  pideTuDecisionAyuda: "Queda registrada y no se puede cambiar.",
  pideTuVisto: "¿Ya lo leíste?",
  pideTuVistoAlerta: "Avisá que ya lo tenés",
  pideTuVistoAyuda: (nombre: string) => `Con un toque, ${nombre} se entera. No hace falta responder.`,
  visto: "Visto",
  aprobar: "Aprobar",
  rechazar: "Rechazar",
  anular: "Anular",
  confirmarAprobar: "¿Aprobar este aviso? No se puede deshacer.",
  confirmarRechazar: "Al rechazarlo no se puede deshacer. Contá el motivo.",
  confirmarAnular: "Al anularlo no se puede deshacer. Contá el motivo.",
  siAprobar: "Sí, aprobar",
  siRechazar: "Sí, rechazar",
  siAnular: "Sí, anular",
  volverAtras: "Volver",
  yaCambio: "Este aviso ya cambió y no admite esta acción. Lo que escribiste sigue acá.",
  noSePuedeResponder: "Este aviso ya no admite respuestas. Lo que escribiste sigue acá.",
  motivo: "Motivo",
  cerrar: "Cerrar",
  // Campana
  campanaTipo: "Avisos directos",
  campanaDetalle: "Ver avisos directos",
} as const;
