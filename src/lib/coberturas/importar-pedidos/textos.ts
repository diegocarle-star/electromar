// Textos visibles y traducción de códigos del importador histórico de pedidos
// (Coberturas especiales, Etapa 2). En voseo.
import { ERRORES_CIERRE } from "../cierres-textos";
import { fechaCorta } from "../formato";
import { ERRORES_PEDIDOS } from "../pedidos-textos";
import { ERRORES_COBERTURAS } from "../textos";
import type { GravedadPedido, TipoProblemaPedido } from "./tipos";

export const TEXTOS_IMPORTAR_PEDIDOS = {
  titulo: "Importar pedidos históricos",
  bajada: "Cargá el Excel de cotizaciones para migrar pedidos abiertos y cerrados. Se procesa acá, en el navegador.",
  volverAPedidos: "Volver a pedidos",
  irAPedidos: "Ir a la bandeja de pedidos",
  importarDesdePadronAviso: "¿Querés importar el histórico de cotizaciones y pedidos?",
  importarDesdePadronEnlace: "Ir a importar pedidos",
  importarHistoricoBoton: "Importar histórico",
  avisoPrivacidad: "El archivo no se sube ni se guarda en el portal: se lee en tu navegador y se envía en lotes seguros.",
  archivo: "Archivo de pedidos (.xlsx)",
  leyendo: "Leyendo las hojas del Excel…",
  importando: (hecho: number, total: number) => `Cargando lote ${hecho} de ${total}…`,
  importar: (n: number) => `Importar ${n} ${n === 1 ? "pedido" : "pedidos"}`,
  elegirOtro: "Elegir otro archivo",
  resumenTitulo: "Resumen antes de importar",
  filasLeidas: "Filas leídas",
  pedidosValidos: "Pedidos listos",
  bloqueantes: "Filas bloqueadas",
  cotizaciones: "Cotizaciones detectadas",
  porHoja: "Por hoja",
  porEstado: "Por estado",
  porCircuito: "Por circuito",
  drogueriasTitulo: "Droguerías a vincular o crear",
  problemasTitulo: "Observaciones por fila",
  avisosPorMotivo: "Cantidad de filas por motivo",
  sinProblemas: "No se detectaron problemas en las filas leídas.",
  problemasBloqueantes: (n: number) =>
    `${n} ${n === 1 ? "fila tiene un error bloqueante" : "filas tienen errores bloqueantes"} y no se van a importar (solo se muestra hoja y fila, sin datos personales).`,
  hojaGeneral: "Toda la hoja",
  columnaHoja: "Hoja",
  columnaFila: "Fila",
  columnaProblema: "Motivo",
  columnaGravedad: "Tipo",
  masProblemas: (extra: number) => `Mostrando las primeras 200 filas; hay ${extra} más.`,
  resultadoTitulo: "Resultado de la importación",
  resultadoParcial: "La carga se frenó en un lote. Podés volver a intentar: los ya cargados no se duplican.",
  pedidosCreados: "Pedidos creados",
  pedidosSinCambios: "Ya estaban importados (sin cambios)",
  afiliadosCreados: "Afiliados históricos creados",
  drogueriasCreadas: "Droguerías creadas",
  cotizacionesCreadas: "Cotizaciones cargadas",
  filasConErrorRpc: "Filas rechazadas por la base",
  errorFormato: "Elegí un archivo Excel (.xlsx).",
  errorTamano: "El archivo pesa más de 10 MB.",
  errorArchivo: "No se pudo leer ese archivo. Revisá que sea un .xlsx válido.",
  errorVacio: "No encontramos filas válidas para importar en ese archivo.",
} as const;

export const NOMBRE_GRAVEDAD_PEDIDO: Record<GravedadPedido, string> = {
  bloqueante: "No se importa",
  aviso: "Aviso",
};

export const NOMBRE_PROBLEMA_PEDIDO: Record<TipoProblemaPedido, string> = {
  hoja_desconocida: "Hoja no reconocida (se ignora)",
  encabezado_no_encontrado: "No encontramos las columnas esperadas",
  dni_invalido: "CUIT / DNI ausente o inválido",
  nombre_vacio: "Sin apellido y nombre del afiliado",
  codigo_confidencial_ausente: "Diagnóstico HIV nuevo sin código confidencial válido",
  medicacion_vacia: "Sin medicación / insumo indicado",
  medicacion_inferida: "Medicación vacía; se completó con el diagnóstico",
  fecha_ilegible: "Fecha corrupta o ilegible (se omite)",
  fecha_futura: "Fecha futura (se omite)",
  fecha_recepcion_faltante: "Sin fecha de recepción; se tomó fecha de respaldo",
  monto_ilegible: "Importe no numérico (queda sin cotizar o como nota)",
  drogueria_duplicada: "Misma droguería repetida en la fila (se cargó como alternativo o nota)",
  texto_largo: "Texto largo recortado para respetar el límite (completo en notas)",
  adjudicacion_dudosa: "La frase de adjudicación nombra varias droguerías, está negada o no se reconoce: se dejó la primera cotización",
  adjudicacion_sin_importe: "Ganó una droguería sin importe cargado: queda sin monto adjudicado y con una observación «A corregir»",
  fecha_dispensa_dudosa: "La fecha de dispensa no cierra con la recepción o la compra: queda vacía (el texto original está en observaciones)",
  posible_duplicado: "Mismo afiliado, medicación y fecha de recepción que otro pedido abierto o cerrado (se importan los dos)",
  fecha_incoherente: "La fecha de compra es más de 30 días anterior a la recepción o de un año que no corresponde: se importó igual, revisala",
  detalle_ausente: "Remite a un comentario que no está en el archivo: queda con una observación «A corregir»",
};

// Va primero en las observaciones del pedido, para que se vea sin abrirlo entero (decisión del usuario, 16/12/2026).
export const observacionSinImporte = (drogueria: string): string =>
  `A corregir: falta el importe de ${drogueria}, la droguería que ganó.`;

// Las fechas que no cierran no se corrigen: queda dicho que la planilla las traía así (decisión del usuario, 16/12/2026).
export const observacionFechasDelExcel = (recepcion: string, compra: string): string =>
  `Así estaba en el Excel: recepción ${fechaCorta(recepcion)} y compra ${fechaCorta(compra)}.`;

// Lo que el importador escribe dentro del pedido cuando reparte o completa los ítems.
export const TEXTOS_ITEMS = {
  cantidad: "Cantidad",
  autorizado: "Autorizado auditoría",
  laboratorio: "Laboratorio",
  medicacionCompleta: "Medicación completa",
  medicacionEnPlanilla: "Medicación en la planilla",
  comentarioMedicacion: "Comentario en medicación",
  detalleAuditoria: "Detalle de auditoría",
  verDetalle: "Ver detalle",
  sinDetalle: "Sin detalle en el Excel",
  sinCantidad: "Sin cantidad en el Excel",
} as const;

export const OBSERVACION_DETALLE_AUSENTE = "A corregir: el Excel remite a un comentario que no está en el archivo.";

export const ERRORES_IMPORTAR_PEDIDOS: Record<string, string> = {
  importacion_cerrada: ERRORES_CIERRE.importacion_cerrada,
  no_autorizado: "No tenés permiso para importar pedidos de Coberturas especiales.",
  lote_invalido: "El lote de pedidos no tiene el formato esperado (de 1 a 100 pedidos).",
  clave_importacion_invalida: "Falta la clave de idempotencia del pedido.",
  dni_invalido: "CUIT / DNI inválido.",
  afiliado_no_encontrado: "Faltan datos del afiliado para crearlo en el padrón.",
  nombre_afiliado_invalido: "Nombre del afiliado inválido.",
  codigo_requerido: "Afiliado confidencial sin código.",
  codigo_invalido: "Código confidencial inválido.",
  circuito_invalido: "Circuito inválido.",
  estado_pedido_invalido: "Estado de pedido inválido.",
  fecha_invalida: "Fecha inválida o anterior al año 2000.",
  fecha_futura: "La fecha no puede ser futura.",
  descripcion_invalida: "Descripción de medicación inválida.",
  cantidad_item_invalida: "Cantidad inválida.",
  precio_invalido: "Importe o precio guía inválido.",
  motivo_requerido: "Falta el motivo requerido.",
  error_interno: "Error interno al guardar la fila en la base.",
};

export const textoDeCodigoImportarPedido = (codigo: string): string =>
  ERRORES_IMPORTAR_PEDIDOS[codigo] ??
  ERRORES_PEDIDOS[codigo] ??
  ERRORES_COBERTURAS[codigo] ??
  ERRORES_IMPORTAR_PEDIDOS.error_interno;
