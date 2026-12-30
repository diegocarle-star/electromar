// Textos visibles y códigos de error propios de pedidos, cotizaciones,
// adjudicación y recupero SUR (Coberturas especiales, Etapa 2). En voseo.
// Ningún código puede estar contenido como subcadena en otro (ni dentro de ERRORES_COBERTURAS).
import { ERROR_GENERICO, ERRORES_COBERTURAS } from "./textos";

export const TEXTOS_PEDIDOS = {
  titulo: "Pedidos",
  tituloDetalle: "Detalle del pedido",
  bajada: "Pedidos de medicación, cotizaciones de droguerías, adjudicación, dispensa y recupero SUR.",
  bajadaNuevo: "Cargá el pedido recibido, los ítems solicitados y el circuito de compra.",
  nuevoPedido: "Nuevo pedido",
  crearPedido: "Crear pedido",
  volverAPedidos: "Volver a pedidos",
  volverAlPedido: "Volver al pedido",
  sinPedidos: "Todavía no hay pedidos cargados.",
  sinResultados: "No hay pedidos con esos filtros.",
  sinItems: "Sin ítems",
  masItems: (extra: number) => `(+${extra} más)`,
  mostrando: (n: number, total: number) => `Mostrando ${n} de ${total} ${total === 1 ? "pedido" : "pedidos"}.`,
  // Bandeja paginada: la base filtra y el navegador pide de a 50.
  mostrandoRango: (desde: number, hasta: number, total: number) =>
    `Mostrando ${desde} a ${hasta} de ${total} ${total === 1 ? "pedido" : "pedidos"}.`,
  anuncioResultados: (total: number, pagina: number, paginas: number) =>
    total === 0
      ? "No hay pedidos con esos filtros."
      : `${total} ${total === 1 ? "pedido" : "pedidos"}. Página ${pagina} de ${paginas}.`,
  cargandoPedidos: "Cargando pedidos…",
  errorBandeja: "No se pudieron cargar los pedidos. Probá de nuevo.",
  reintentar: "Reintentar",
  paginacion: "Páginas de pedidos",
  paginaAnterior: "Anterior",
  paginaSiguiente: "Siguiente",
  paginaDe: (pagina: number, paginas: number) => `Página ${pagina} de ${paginas}`,
  avisoEnCurso: "Estás viendo los pedidos en curso. Para ver también los dispensados y anulados, elegí «Todos» o buscá por nombre, DNI, código o número.",
  excelDemasiados: (maximo: number) =>
    `Hay más de ${maximo.toLocaleString("es-AR")} pedidos con estos filtros: son demasiados para un solo Excel. Filtrá un poco más y probá de nuevo.`,

  // Filtros y columnas de bandeja
  buscar: "Buscar por N°, afiliado, DNI, código, medicación o droguería",
  filtroCircuito: "Circuito",
  filtroSur: "Recupero SUR",
  filtroEstado: "Estado del pedido",
  todos: "Todos",
  masFiltros: "Más filtros",
  verIndicadores: "Ver indicadores",
  enCurso: "En curso",
  columnaNumero: "N°",
  columnaRecepcion: "Recepción",
  columnaAfiliado: "Afiliado",
  columnaCircuito: "Circuito",
  columnaMedicacion: "Medicación",
  columnaEstado: "Estado",
  columnaAdjudicacion: "Adjudicación",
  columnaSur: "SUR",
  cotizacionesCantidad: (n: number) => (n === 1 ? "1 cotización" : `${n} cotizaciones`),
  sinCotizacionesCorto: "Sin cotizaciones",
  sinAdjudicar: "Sin adjudicar",

  // KPIs y SUR en bandeja
  kpiActivos: "Pedidos no anulados",
  kpiDispensados: "Dispensados",
  kpiPromCompra: "Prom. hasta compra",
  kpiPromDispensa: "Prom. hasta dispensa",
  kpiAhorroGuia: "Ahorro vs. guía",
  kpiSurRecuperable: "SUR recuperable",
  kpiDias: (n: number) => `${n.toLocaleString("es-AR")} días`,
  surResumenDetalle: (p: number, pres: number, c: number) => `Pend.: ${p} · Pres.: ${pres} · Cob.: ${c}`,

  // Secciones de detalle y nuevo pedido
  resumenPedido: "Datos del pedido",
  itemsPedido: "Ítems solicitados",
  campoCoberturaAuditoria: "Auditoría médica",
  cotizacionesCompulsa: "Cotizaciones y compulsa",
  adjudicacion: "Adjudicación",
  dispensa: "Registrar dispensa",
  seguimientoSur: "Seguimiento y recupero SUR",
  historialEventos: "Historial de eventos",
  verFichaAfiliado: "Ver ficha completa",
  editarAfiliado: "Editar afiliado",
  observacionesBtn: "Observaciones",
  agregarObservaciones: "Agregar observaciones",
  editarObservaciones: "Editar observaciones",
  guardarObservaciones: "Guardar observaciones",
  observacionesGuardadas: "Observaciones guardadas.",
  sinObservaciones: "Todavía no hay observaciones cargadas en este pedido.",
  fechaRecepcionAutomatica: "Se fija automáticamente con la fecha de hoy al crear el pedido.",
  confidencialCodigoAviso: "Afiliado confidencial: acá se muestra solo su código y sin DNI. Para ver el nombre real abrí su ficha.",

  // Alta de pedido
  seleccionarAfiliado: "Afiliado",
  buscarAfiliado: "Buscar afiliado por nombre, código o DNI",
  incluirDadosDeBaja: "Incluir afiliados dados de baja",
  afiliadoDeBaja: "Dado de baja",
  sinAfiliadosCoinciden: "No encontramos afiliados con esa búsqueda.",
  medicacionHabitualSugerida: "Medicación habitual del afiliado (tocá para agregar como ítem)",
  agregarItem: "Agregar ítem",
  quitarItem: "Quitar ítem",
  campoCircuito: "Circuito",
  campoFechaRecepcion: "Fecha de recepción",
  campoSituacionSss: "Situación SSS (opcional)",
  campoLugarEntrega: "Lugar de entrega (opcional)",
  campoPrecioGuia: "Precio guía total (opcional)",
  campoPrecioMisValidaciones: "Precio Mis Validaciones (opcional)",
  campoExigeMarca: "Exige marca (no admite alternativo)",
  campoObservaciones: "Observaciones (opcional)",
  campoDroga: "Droga del vademécum (opcional)",
  sinDrogaVademecum: "Sin droga del vademécum",
  campoDescripcionItem: "Descripción de la medicación",
  campoCantidad: "Cantidad de envases",
  campoCantidadAutorizada: "Cantidad autorizada (opcional)",
  campoLaboratorio: "Laboratorio (opcional)",
  campoAplicaSur: "Recupero SUR",
  siAplicaSur: "Aplica SUR",
  noAplicaSur: "No",

  // Cotizaciones, adjudicación, dispensa, seguimiento y estados
  cargarCotizacion: "Cargar cotización",
  editarCotizacion: "Editar cotización",
  drogueriaLabel: "Droguería",
  estadoCotizacionLabel: "Alcance de la cotización",
  tipoOfertaLabel: "Tipo de oferta",
  importeTotalLabel: "Importe total",
  plazoEntregaLabel: "Plazo de entrega (opcional)",
  plazoPagoLabel: "Plazo de pago (opcional)",
  desglosePorItemLabel: "Precio de cada medicamento",
  desglosePorItemAyuda: "Por la cantidad total pedida. Hace falta para repartir entre droguerías.",
  preciosNoSuman: (suma: string, total: string) => `Los precios suman ${suma} y el total cargado es ${total}.`,
  completasElegibles: "Completas elegibles",
  parcialesSeparadas: "Cotizaciones parciales (no ganan automáticamente)",
  excluidasPorMarca: "Excluidas por ser alternativo (el pedido exige marca)",
  noCotizanLista: "Droguerías que no cotizaron",
  adjudicadaEtiqueta: "Adjudicada",
  mejorOferta: "Mejor oferta",
  ahorroVsGuiaTexto: (ahorro: string, porcentaje: number | null) =>
    porcentaje !== null ? `Ahorro vs. precio guía: ${ahorro} (${porcentaje.toLocaleString("es-AR")} %).` : `Ahorro vs. precio guía: ${ahorro}.`,
  seleccionarCotizacion: "Cotización a adjudicar",
  motivoEleccionLabel: "Motivo de elección",
  autorizadoPorLabel: "Autorizado por (opcional)",
  fechaAutorizacionLabel: "Fecha de autorización",
  montosSurPrecargaLabel: "Montos recuperables SUR por ítem (opcional)",
  montosSurAyuda: "Si los dejás sin tocar y la cotización tiene desglose, la base los precarga sola.",
  adjudicar: "Adjudicar",
  // Repartir entre droguerías (un medicamento a cada cotización)
  modoReparto: "Repartir entre droguerías",
  modoRepartoNoDisponible: "Para repartir, cargá el precio de cada medicamento en las cotizaciones de al menos dos droguerías.",
  repartoMasBarata: "Más barata",
  repartoSinPrecios: "No hay precios cargados para este medicamento.",
  repartoTotal: "Total",
  repartoFaltaElegir: "Elegí una droguería para cada medicamento.",
  repartoUnaSolaDrogueria: "Elegiste la misma droguería para todos. Usá «Con una cotización».",
  repartoMotivoAyuda: "Obligatorio si algún medicamento no va a su precio más bajo.",
  repartoSurAyuda: "Los que no toques se completan con el precio elegido de cada medicamento.",
  repartida: "Repartida",
  columnaReparto: "Adjudicado a",
  // Acuerdo con el médico (sin droguería ni cotización)
  modoAdjudicacion: "¿Cómo se adjudica?",
  modoCotizacion: "Con una cotización",
  modoCotizacionNoDisponible: "No hay cotizaciones que se puedan adjudicar.",
  acuerdoMedico: "Acuerdo con el médico",
  acuerdoAyuda: "Las cotizaciones quedan guardadas para comparar. No se adjudica a ninguna droguería.",
  importeAcordadoLabel: "Importe acordado",
  importeAcordadoAyuda: "Sin puntos de miles. Ejemplo: 3100000,50.",
  detalleAcuerdoLabel: "Detalle del acuerdo",
  detalleAcuerdoAyuda: "Con qué médico y qué se acordó.",
  registrarAcuerdo: "Registrar acuerdo",
  acuerdoRegistrado: "Acuerdo registrado.",
  // diferencia: mejor cotización menos lo acordado; monto: su valor sin signo, ya formateado.
  comparacionAcuerdo: (diferencia: number, monto: string) =>
    diferencia === 0 ? "Igual que la mejor cotización" : `${monto} ${diferencia > 0 ? "menos" : "más"} que la mejor cotización`,
  avisoAcuerdo: (acordado: string, comparacion: string | null) =>
    comparacion === null
      ? `Se acordó con el médico por ${acordado}. No hay una cotización completa para comparar.`
      : `Se acordó con el médico por ${acordado}: ${comparacion.charAt(0).toLowerCase()}${comparacion.slice(1)}.`,
  registrarDispensa: "Registrar dispensa",
  fechaDispensaLabel: "Fecha de dispensa",
  anularPedido: "Anular pedido",
  motivoAnulacionLabel: "Motivo de anulación (obligatorio)",
  confirmarAnulacion: "Confirmar anulación",
  informadoCoberturasLabel: "Informado a Coberturas",
  facturaRecibidaLabel: "Factura recibida",
  surEstadoLabel: "Estado recupero SUR",
  guardarCotizacion: "Guardar cotización",
  guardarSeguimiento: "Guardar seguimiento",
  cancelar: "Cancelar",
  guardando: "Guardando…",

  // Mensajes de feedback
  cotizacionGuardada: "Cotización guardada.",
  pedidoAdjudicado: "Pedido adjudicado.",
  estadoActualizado: "Estado actualizado.",
  dispensaRegistrada: "Dispensa registrada.",
  seguimientoGuardado: "Seguimiento actualizado.",

  // Avisos y textos de estado/solo lectura
  exigeMarca: "Exige marca (no admite alternativo)",
  soloLecturaImportado: "Pedido histórico importado: es de solo lectura (podés seguir agregando o editando observaciones).",
  alertaCronicidadVencida: "Atención: el formulario de cronicidad de este afiliado está vencido.",
  alertaFormularioPendiente: "Hay un formulario de este afiliado esperando la autorización del médico. Mientras tanto vale el anterior.",
  medicacionAutorizadaTitulo: "Autorizada por el médico (tocá para agregar como ítem)",
  medicacionAreaTitulo: "Agregada por el área (tocá para agregar como ítem)",
  alertaDispensaReciente: (fecha: string) =>
    `Atención: este afiliado tuvo una dispensa reciente (el ${fecha}).`,
  motivoRequeridoAyuda: "Obligatorio si no elegís la oferta completa más barata o si es parcial.",

  // Ficha del afiliado
  ultimosPedidos: "Últimos pedidos",
  sinPedidosAfiliado: "Este afiliado todavía no tiene pedidos registrados.",
  verTodosPedidos: "Ver bandeja de pedidos",
} as const;

// Códigos nuevos de las RPC de pedidos (no duplicar ni pisar ERRORES_COBERTURAS).
export const ERRORES_PEDIDOS: Record<string, string> = {
  pedido_no_encontrado: "No encontramos ese pedido.",
  pedido_solo_lectura: "Ese pedido histórico es de solo lectura y no se puede modificar.",
  pedido_no_editable: "En el estado actual del pedido no se puede hacer ese cambio.",
  items_requeridos: "Agregá al menos un ítem al pedido.",
  cantidad_item_invalida: "La cantidad del ítem tiene que ser mayor a 0 y hasta 10.000.",
  situacion_sss_invalida: "La situación SSS es muy larga (máximo 80 caracteres, en una línea).",
  lugar_entrega_invalido: "El lugar de entrega es muy largo (máximo 120 caracteres, en una línea).",
  observaciones_largas: "Las observaciones son muy largas (máximo 2000 caracteres; 500 en cotizaciones).",
  laboratorio_invalido: "El laboratorio es muy largo (máximo 120 caracteres, en una línea).",
  cotizacion_estado_invalido: "Elegí si la cotización es completa, parcial o si no cotiza.",
  tipo_oferta_invalido: "Elegí si la oferta es de marca o alternativa.",
  importe_invalido: "El importe tiene que ser mayor a 0 (si no cotiza, dejalo vacío).",
  desglose_invalido: "Revisá el desglose por ítem: cada importe debe ser mayor a 0 y corresponder al pedido.",
  plazo_invalido: "El plazo es muy largo (máximo 80 caracteres, en una línea).",
  cotizacion_no_encontrada: "No encontramos esa cotización en este pedido.",
  cotizacion_no_adjudicable: "No podés adjudicar una droguería que no cotizó.",
  alternativo_no_permitido: "Este pedido exige marca y no admite alternativas.",
  motivo_requerido: "Escribí un motivo (al menos 3 caracteres).",
  motivo_invalido: "El motivo es muy largo (máximo 500 caracteres).",
  autorizado_por_invalido: "El dato de autorización es muy largo (máximo 120 caracteres, en una línea).",
  monto_sur_invalido: "El monto SUR debe ser mayor a 0 y solo va en ítems con recupero SUR.",
  estado_pedido_invalido: "Elegí un estado de pedido válido.",
  transicion_invalida: "Ese cambio de estado no está permitido.",
  sur_estado_invalido: "Elegí un estado de recupero SUR válido.",
  sin_items_sur: "Este pedido no tiene ítems con recupero SUR.",
  acuerdo_sin_cotizaciones: "Cargá al menos una cotización antes de registrar un acuerdo con el médico.",
};

export function codigoDeErrorPedido(mensaje: string): string | null {
  return (
    Object.keys(ERRORES_PEDIDOS).find((c) => mensaje.includes(c)) ??
    Object.keys(ERRORES_COBERTURAS).find((c) => mensaje.includes(c)) ??
    null
  );
}

export function mensajeDeErrorPedido(mensaje: string): string {
  const codigo = codigoDeErrorPedido(mensaje);
  if (!codigo) return ERROR_GENERICO;
  return ERRORES_PEDIDOS[codigo] ?? ERRORES_COBERTURAS[codigo] ?? ERROR_GENERICO;
}

// En el acuerdo con el médico el motivo se carga como "Detalle del acuerdo": el
// mensaje tiene que nombrar el campo que la persona ve.
export function mensajeParaAcuerdo(error: string): string {
  if (error === ERRORES_PEDIDOS.motivo_requerido) return "Escribí el detalle del acuerdo (al menos 3 caracteres).";
  if (error === ERRORES_PEDIDOS.motivo_invalido) return "El detalle del acuerdo es muy largo (máximo 500 caracteres).";
  return error;
}
