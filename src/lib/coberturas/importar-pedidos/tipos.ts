// Tipos puros del importador histórico de pedidos (Coberturas especiales, Etapa 2).
// Sin dependencias de navegador ni servidor; usa solo imports relativos.
import type { EstadoCotizacion, EstadoPedido, TipoOferta } from "../estados";
import type { Circuito } from "../textos";

export type TipoHojaPedidos =
  | "en_proceso"
  | "autoriz_dispensa"
  | "ok_cierre"
  | "richardet"
  | "osyc_ec"
  | "bienestar";

export const TIPOS_PROBLEMA_PEDIDOS = [
  "hoja_desconocida",
  "encabezado_no_encontrado",
  "dni_invalido",
  "nombre_vacio",
  "codigo_confidencial_ausente",
  "medicacion_vacia",
  "medicacion_inferida",
  "fecha_ilegible",
  "fecha_futura",
  "fecha_recepcion_faltante",
  "monto_ilegible",
  "drogueria_duplicada",
  "texto_largo",
  "adjudicacion_dudosa",
  "adjudicacion_sin_importe",
  "fecha_dispensa_dudosa",
  "posible_duplicado",
  "fecha_incoherente",
  "detalle_ausente",
] as const;
export type TipoProblemaPedido = (typeof TIPOS_PROBLEMA_PEDIDOS)[number];

export type GravedadPedido = "bloqueante" | "aviso";
export const GRAVEDAD_PEDIDO: Record<TipoProblemaPedido, GravedadPedido> = {
  hoja_desconocida: "aviso",
  encabezado_no_encontrado: "bloqueante",
  dni_invalido: "bloqueante",
  nombre_vacio: "bloqueante",
  codigo_confidencial_ausente: "bloqueante",
  medicacion_vacia: "bloqueante",
  medicacion_inferida: "aviso",
  fecha_ilegible: "aviso",
  fecha_futura: "aviso",
  fecha_recepcion_faltante: "aviso",
  monto_ilegible: "aviso",
  drogueria_duplicada: "aviso",
  texto_largo: "aviso",
  adjudicacion_dudosa: "aviso",
  adjudicacion_sin_importe: "aviso",
  fecha_dispensa_dudosa: "aviso",
  posible_duplicado: "aviso",
  fecha_incoherente: "aviso",
  detalle_ausente: "aviso",
};

// Ubicación por hoja y fila (nunca lleva DNI, nombre ni diagnóstico).
export type ProblemaPedido = {
  hoja: string;
  fila: number;
  tipo: TipoProblemaPedido;
  gravedad: GravedadPedido;
};

export type AfiliadoMinimoImportable = {
  cuil: string | null;
  cuil_titular: string | null;
  apellido_nombre: string;
  es_confidencial: boolean;
  codigo_confidencial: string | null;
  obra_social: string | null;
  plan: string | null;
  provincia: string | null;
  localidad: string | null;
  circuito: Circuito;
  activo: boolean;
};

export type ItemPedidoImportable = {
  descripcion: string;
  cantidad: number;
  // La presentación o el texto original de CANTIDAD; si está, se muestra en lugar del número.
  cantidad_texto?: string | null;
  cantidad_autorizada: number | null;
  laboratorio: string | null;
  aplica_sur: boolean;
};

export type CotizacionImportable = {
  drogueria: string;
  estado: EstadoCotizacion;
  tipo_oferta: TipoOferta;
  importe: number | null;
  observaciones: string | null;
};

export type PedidoImportable = {
  importacion_clave: string;
  dni: string;
  afiliado: AfiliadoMinimoImportable;
  circuito: Circuito;
  estado: EstadoPedido;
  situacion_sss: string | null;
  fecha_recepcion: string;
  fecha_pedido_droguerias: string | null;
  fecha_presupuestos: string | null;
  fecha_autorizacion: string | null;
  fecha_dispensa: string | null;
  autorizado_por_texto: string | null;
  exige_marca: boolean;
  precio_guia: number | null;
  precio_mis_validaciones: number | null;
  monto_adjudicado: number | null;
  cotizacion_adjudicada_indice: number | null;
  motivo_eleccion: string | null;
  lugar_entrega: string | null;
  informado_coberturas: boolean;
  factura_recibida: boolean;
  observaciones: string | null;
  cobertura_auditoria?: string | null;
  // Solo en los anulados: el texto de la planilla que dice que la compra no se hizo.
  motivo_anulacion?: string;
  item: ItemPedidoImportable;
  items_adicionales?: ItemPedidoImportable[];
  cotizaciones: CotizacionImportable[];
};

export type ResumenImportacionPedidos = {
  hojas: { nombre: string; filas: number }[];
  filasLeidas: number;
  pedidosValidos: number;
  bloqueantes: number;
  cotizaciones: number;
  droguerias: string[];
  porEstado: Partial<Record<EstadoPedido, number>>;
  porCircuito: Partial<Record<Circuito, number>>;
  problemasPorTipo: Partial<Record<TipoProblemaPedido, number>>;
};

// Hoja y fila de cada pedido (mismo orden que `pedidos`): ubica rechazos y duplicados.
export type OrigenPedido = { hoja: string; fila: number };

export type ResultadoImportacionPedidos = {
  pedidos: PedidoImportable[];
  origenes: OrigenPedido[];
  problemas: ProblemaPedido[];
  resumen: ResumenImportacionPedidos;
};
