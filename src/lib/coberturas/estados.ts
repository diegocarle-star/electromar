// Estados, transiciones y etiquetas de pedidos, cotizaciones y recupero SUR
// (Coberturas especiales, Etapa 2). Espejo para la UI; la autoridad está en SQL.
// Sin "server-only": funciones puras probadas en pruebas/coberturas.

export const ESTADOS_PEDIDO = [
  "recibida",
  "en_cotizacion",
  "en_autorizacion",
  "adjudicado",
  "disponible",
  "dispensado",
  "anulado",
] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

export const ESTADOS_TERMINALES: readonly EstadoPedido[] = ["dispensado", "anulado"];

export const NOMBRE_ESTADO_PEDIDO: Record<EstadoPedido, string> = {
  recibida: "Recibida",
  en_cotizacion: "En cotización",
  en_autorizacion: "En autorización",
  adjudicado: "Adjudicado",
  disponible: "Disponible para retirar",
  dispensado: "Dispensado",
  anulado: "Anulado",
};

export type ClaseEstadoPedido = "gris" | "amarillo" | "verde" | "rojo";
export const CLASE_ESTADO_PEDIDO: Record<EstadoPedido, ClaseEstadoPedido> = {
  recibida: "gris",
  en_cotizacion: "amarillo",
  en_autorizacion: "amarillo",
  adjudicado: "verde",
  disponible: "verde",
  dispensado: "verde",
  anulado: "rojo",
};

export const ESTADOS_COTIZACION = ["completa", "parcial", "no_cotiza"] as const;
export type EstadoCotizacion = (typeof ESTADOS_COTIZACION)[number];
export const NOMBRE_ESTADO_COTIZACION: Record<EstadoCotizacion, string> = {
  completa: "Completa",
  parcial: "Parcial",
  no_cotiza: "No cotiza",
};

export const TIPOS_OFERTA = ["marca", "alternativo"] as const;
export type TipoOferta = (typeof TIPOS_OFERTA)[number];
export const NOMBRE_TIPO_OFERTA: Record<TipoOferta, string> = {
  marca: "Marca",
  alternativo: "Alternativo",
};

export const ESTADOS_SUR_PEDIDO = ["no_aplica", "pendiente", "presentado", "cobrado"] as const;
export type EstadoSurPedido = (typeof ESTADOS_SUR_PEDIDO)[number];
export const NOMBRE_ESTADO_SUR: Record<EstadoSurPedido, string> = {
  no_aplica: "No aplica",
  pendiente: "Pendiente",
  presentado: "Presentado",
  cobrado: "Cobrado",
};

export const TIPOS_EVENTO_PEDIDO = [
  "creado",
  "estado_cambiado",
  "cotizacion_guardada",
  "adjudicado",
  "dispensado",
  "anulado",
  "seguimiento_actualizado",
  "observaciones_actualizadas",
] as const;
export type TipoEventoPedido = (typeof TIPOS_EVENTO_PEDIDO)[number];
export const NOMBRE_EVENTO_PEDIDO: Record<TipoEventoPedido, string> = {
  creado: "Pedido creado",
  estado_cambiado: "Cambio de estado",
  cotizacion_guardada: "Cotización cargada",
  adjudicado: "Adjudicado",
  dispensado: "Dispensado",
  anulado: "Anulado",
  seguimiento_actualizado: "Seguimiento actualizado",
  observaciones_actualizadas: "Observaciones actualizadas",
};

// Transiciones habilitadas vía cob_cambiar_estado (adjudicar y dispensar usan sus propias RPC).
const TRANSICIONES_MANUALES: Record<EstadoPedido, readonly EstadoPedido[]> = {
  recibida: ["en_cotizacion", "anulado"],
  en_cotizacion: ["en_autorizacion", "recibida", "anulado"],
  en_autorizacion: ["en_cotizacion", "anulado"],
  adjudicado: ["disponible", "anulado"],
  disponible: ["adjudicado", "anulado"],
  dispensado: [],
  anulado: [],
};

export const esEstadoTerminal = (estado: EstadoPedido): boolean => ESTADOS_TERMINALES.includes(estado);

export const esPedidoSoloLectura = (pedido: { estado: EstadoPedido; importado: boolean }): boolean =>
  pedido.importado && esEstadoTerminal(pedido.estado);

export const transicionesPermitidas = (estado: EstadoPedido): readonly EstadoPedido[] => TRANSICIONES_MANUALES[estado];

export const puedeTransicionar = (desde: EstadoPedido, hacia: EstadoPedido): boolean =>
  TRANSICIONES_MANUALES[desde].includes(hacia);

export const puedeCotizar = (estado: EstadoPedido): boolean =>
  estado === "recibida" || estado === "en_cotizacion" || estado === "en_autorizacion";

export const puedeAdjudicar = (estado: EstadoPedido): boolean =>
  estado === "en_cotizacion" || estado === "en_autorizacion";

export const puedeDispensar = (estado: EstadoPedido): boolean =>
  estado === "adjudicado" || estado === "disponible";

export const puedeEditarSeguimiento = (estado: EstadoPedido): boolean => estado !== "anulado";
