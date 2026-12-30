// Validaciones puras de formularios de pedidos, cotizaciones, adjudicación,
// cambio de estado, dispensa y recupero SUR (Coberturas especiales, Etapa 2).
// Espejo de las restricciones de las RPC cob_* en Postgres. Sin "server-only".
import { esFecha } from "./cronicidad";
import {
  esUnidadConcentracion,
  esUnidadDosis,
  parsearDecimalDosis,
  type UnidadConcentracion,
  type UnidadDosis,
} from "./dosis";
import {
  ESTADOS_COTIZACION,
  ESTADOS_PEDIDO,
  ESTADOS_SUR_PEDIDO,
  puedeTransicionar,
  TIPOS_OFERTA,
  type EstadoCotizacion,
  type EstadoPedido,
  type EstadoSurPedido,
  type TipoOferta,
} from "./estados";
import { parsearNumero } from "./padron";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { CIRCUITOS, ERRORES_COBERTURAS, type Circuito } from "./textos";
import { LIMITES, largo, limpiar } from "./validar";

export const LIMITES_PEDIDOS = {
  situacionSssMax: 80,
  lugarEntregaMax: 120,
  autorizadoPorMax: 120,
  laboratorioMax: 120,
  plazoMax: 80,
  observacionesPedidoMax: 2000,
  observacionesCotizacionMax: 500,
  motivoMin: 3,
  motivoMax: 500,
  descripcionMin: LIMITES.descripcionMin,
  descripcionMax: LIMITES.descripcionMax,
  cantidadItemMax: 10000,
  itemsMax: 50,
  precioMaxExclusive: 10_000_000_000,
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };
type CodigoError = keyof typeof ERRORES_PEDIDOS | keyof typeof ERRORES_COBERTURAS;

const fallo = (codigo: CodigoError): { ok: false; error: string } => ({
  ok: false,
  error: ERRORES_PEDIDOS[codigo] ?? ERRORES_COBERTURAS[codigo],
});

const esTexto = (v: unknown): v is string => typeof v === "string";
const esUno = <T extends string>(lista: readonly T[], v: unknown): v is T =>
  esTexto(v) && (lista as readonly string[]).includes(v);

function textoOpcional(v: unknown, max: number, unaLinea = true): string | null | "largo" {
  if (v === null || v === undefined) return null;
  if (!esTexto(v)) return "largo";
  const t = limpiar(v);
  if (t === "") return null;
  return largo(t) > max || (unaLinea && /[\r\n]/.test(t)) ? "largo" : t;
}

function enteroPositivo(v: unknown): number | null | "invalido" {
  if (v === null || v === undefined || (esTexto(v) && limpiar(v) === "")) return null;
  if (typeof v === "boolean") return "invalido";
  const n = typeof v === "number" ? v : Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : "invalido";
}

function decimalPositivo(v: unknown, max: number, excluyente = false): number | null | "invalido" {
  if (v === null || v === undefined || v === "") return null;
  let num: number | null | "invalido";
  if (typeof v === "number") {
    num = Number.isFinite(v) ? Math.round(v * 100) / 100 : "invalido";
  } else if (esTexto(v)) {
    num = parsearNumero(v);
  } else {
    return "invalido";
  }
  if (num === null || num === "invalido") return num;
  if (num <= 0 || (excluyente ? num >= max : num > max)) return "invalido";
  return num;
}

function validarFecha(v: unknown, hoy: string, obligatoria: boolean): Resultado<string | null> {
  if (v === null || v === undefined || (esTexto(v) && limpiar(v) === "")) {
    return obligatoria ? fallo("fecha_invalida") : { ok: true, datos: null };
  }
  if (!esFecha(v) || v < LIMITES.fechaMinima) return fallo("fecha_invalida");
  if (v > hoy) return fallo("fecha_futura");
  return { ok: true, datos: v };
}

// --- 1) Nuevo pedido ---
export type ItemPedidoPayload = {
  droga_id: number | null;
  descripcion: string;
  cantidad: number;
  cantidad_autorizada: number | null;
  laboratorio: string | null;
  aplica_sur?: boolean;
  envase_cantidad?: number;
  envase_unidad?: UnidadDosis;
  concentracion_valor?: number;
  concentracion_unidad?: UnidadConcentracion;
};

export type DatosNuevoPedido = {
  afiliado_id: number;
  circuito: Circuito;
  fecha_recepcion: string;
  situacion_sss: string | null;
  exige_marca: boolean;
  precio_guia: number | null;
  precio_mis_validaciones: number | null;
  lugar_entrega: string | null;
  observaciones: string | null;
  items: ItemPedidoPayload[];
};

export function validarNuevoPedido(
  d: {
    afiliadoId?: unknown;
    circuito?: unknown;
    fechaRecepcion?: unknown;
    situacionSss?: unknown;
    exigeMarca?: unknown;
    precioGuia?: unknown;
    precioMisValidaciones?: unknown;
    lugarEntrega?: unknown;
    observaciones?: unknown;
    items?: unknown;
  } | null | undefined,
  hoy: string,
): Resultado<DatosNuevoPedido> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  const afiliadoId = enteroPositivo(d.afiliadoId);
  if (afiliadoId === null || afiliadoId === "invalido") return fallo("afiliado_no_encontrado");
  if (!esUno(CIRCUITOS, d.circuito)) return fallo("circuito_invalido");

  const situacionSss = textoOpcional(d.situacionSss, LIMITES_PEDIDOS.situacionSssMax);
  if (situacionSss === "largo") return fallo("situacion_sss_invalida");

  const precioGuia = decimalPositivo(d.precioGuia, LIMITES_PEDIDOS.precioMaxExclusive, true);
  if (precioGuia === "invalido") return fallo("precio_invalido");

  const precioMis = decimalPositivo(d.precioMisValidaciones, LIMITES_PEDIDOS.precioMaxExclusive, true);
  if (precioMis === "invalido") return fallo("precio_invalido");

  const lugarEntrega = textoOpcional(d.lugarEntrega, LIMITES_PEDIDOS.lugarEntregaMax);
  if (lugarEntrega === "largo") return fallo("lugar_entrega_invalido");

  const observaciones = textoOpcional(d.observaciones, LIMITES_PEDIDOS.observacionesPedidoMax, false);
  if (observaciones === "largo") return fallo("observaciones_largas");

  if (!Array.isArray(d.items)) return fallo("datos_invalidos");
  if (d.items.length === 0) return fallo("items_requeridos");
  if (d.items.length > LIMITES_PEDIDOS.itemsMax) return fallo("datos_invalidos");

  const items: ItemPedidoPayload[] = [];
  for (const raw of d.items as Record<string, unknown>[]) {
    if (!raw || typeof raw !== "object") return fallo("datos_invalidos");
    const drogaId = enteroPositivo(raw.drogaId);
    if (drogaId === "invalido") return fallo("droga_no_encontrada");

    const descripcion = esTexto(raw.descripcion) ? limpiar(raw.descripcion) : "";
    if (
      largo(descripcion) < LIMITES_PEDIDOS.descripcionMin ||
      largo(descripcion) > LIMITES_PEDIDOS.descripcionMax ||
      /[\r\n]/.test(descripcion)
    ) {
      return fallo("descripcion_invalida");
    }

    const cantidad = decimalPositivo(raw.cantidad, LIMITES_PEDIDOS.cantidadItemMax);
    if (cantidad === null || cantidad === "invalido") return fallo("cantidad_item_invalida");

    const cantidadAutorizada = decimalPositivo(raw.cantidadAutorizada, LIMITES_PEDIDOS.cantidadItemMax);
    if (cantidadAutorizada === "invalido") return fallo("cantidad_item_invalida");

    const laboratorio = textoOpcional(raw.laboratorio, LIMITES_PEDIDOS.laboratorioMax);
    if (laboratorio === "largo") return fallo("laboratorio_invalido");

    const envCant = parsearDecimalDosis(raw.envaseCantidad);
    if (envCant === "invalido") {
      return { ok: false, error: "Si indicás el contenido por envase, completá un valor mayor a 0 y elegí su unidad." };
    }
    const envUnidRaw = esTexto(raw.envaseUnidad) ? limpiar(raw.envaseUnidad) : "";
    if (envUnidRaw !== "" && !esUnidadDosis(envUnidRaw)) return fallo("datos_invalidos");
    if ((envCant !== null && !esUnidadDosis(envUnidRaw)) || (envCant === null && envUnidRaw !== "")) {
      return { ok: false, error: "Si indicás el contenido por envase, completá un valor mayor a 0 y elegí su unidad." };
    }

    const concVal = parsearDecimalDosis(raw.concentracionValor);
    if (concVal === "invalido") {
      return { ok: false, error: "Si indicás concentración, completá un valor mayor a 0 y elegí su unidad (mg, mcg, g o UI/ml)." };
    }
    const concUnidRaw = esTexto(raw.concentracionUnidad) ? limpiar(raw.concentracionUnidad) : "";
    if (concUnidRaw !== "" && !esUnidadConcentracion(concUnidRaw)) return fallo("datos_invalidos");
    if ((concVal !== null && !esUnidadConcentracion(concUnidRaw)) || (concVal === null && concUnidRaw !== "")) {
      return { ok: false, error: "Si indicás concentración, completá un valor mayor a 0 y elegí su unidad (mg, mcg, g o UI/ml)." };
    }

    items.push({
      droga_id: drogaId,
      descripcion,
      cantidad,
      cantidad_autorizada: cantidadAutorizada,
      laboratorio,
      ...(typeof raw.aplicaSur === "boolean" ? { aplica_sur: raw.aplicaSur } : {}),
      ...(envCant !== null && esUnidadDosis(envUnidRaw) ? { envase_cantidad: envCant, envase_unidad: envUnidRaw } : {}),
      ...(concVal !== null && esUnidadConcentracion(concUnidRaw)
        ? { concentracion_valor: concVal, concentracion_unidad: concUnidRaw }
        : {}),
    });
  }

  return {
    ok: true,
    datos: {
      afiliado_id: afiliadoId,
      circuito: d.circuito,
      // Regla operativa: la fecha de recepción siempre es el día de carga.
      fecha_recepcion: hoy,
      situacion_sss: situacionSss,
      exige_marca: d.exigeMarca === true,
      precio_guia: precioGuia,
      precio_mis_validaciones: precioMis,
      lugar_entrega: lugarEntrega,
      observaciones,
      items,
    },
  };
}

// --- 2) Cotización ---
export type DatosCotizacion = {
  drogueria_id: number;
  estado: EstadoCotizacion;
  tipo_oferta: TipoOferta;
  importe: number | null;
  desglose: { item_id: number; importe: number }[] | null;
  plazo_entrega: string | null;
  plazo_pago: string | null;
  observaciones: string | null;
};

export function validarCotizacion(
  d: {
    drogueriaId?: unknown;
    estado?: unknown;
    tipoOferta?: unknown;
    importe?: unknown;
    desglose?: unknown;
    plazoEntrega?: unknown;
    plazoPago?: unknown;
    observaciones?: unknown;
  } | null | undefined,
): Resultado<DatosCotizacion> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  const drogueriaId = enteroPositivo(d.drogueriaId);
  if (drogueriaId === null || drogueriaId === "invalido") return fallo("drogueria_no_encontrada");
  if (!esUno(ESTADOS_COTIZACION, d.estado)) return fallo("cotizacion_estado_invalido");

  const tipoOferta = esTexto(d.tipoOferta) && limpiar(d.tipoOferta) === "" ? "marca" : (d.tipoOferta ?? "marca");
  if (!esUno(TIPOS_OFERTA, tipoOferta)) return fallo("tipo_oferta_invalido");

  const importe = decimalPositivo(d.importe, LIMITES_PEDIDOS.precioMaxExclusive, true);
  if (importe === "invalido") return fallo("importe_invalido");

  let desglose: { item_id: number; importe: number }[] | null = null;
  if (d.desglose !== undefined && d.desglose !== null) {
    if (!Array.isArray(d.desglose) || d.desglose.length === 0 || d.desglose.length > LIMITES_PEDIDOS.itemsMax) {
      return fallo("desglose_invalido");
    }
    const vistos = new Set<number>();
    desglose = [];
    for (const row of d.desglose as { itemId?: unknown; importe?: unknown }[]) {
      const itemId = enteroPositivo(row?.itemId);
      const itemImp = decimalPositivo(row?.importe, LIMITES_PEDIDOS.precioMaxExclusive, true);
      if (itemId === null || itemId === "invalido" || vistos.has(itemId) || itemImp === null || itemImp === "invalido") {
        return fallo("desglose_invalido");
      }
      vistos.add(itemId);
      desglose.push({ item_id: itemId, importe: itemImp });
    }
  }

  if (d.estado === "no_cotiza") {
    if (importe !== null) return fallo("importe_invalido");
    if (desglose !== null) return fallo("desglose_invalido");
  } else if (importe === null) {
    return fallo("importe_invalido");
  }

  const plazoEntrega = textoOpcional(d.plazoEntrega, LIMITES_PEDIDOS.plazoMax);
  if (plazoEntrega === "largo") return fallo("plazo_invalido");
  const plazoPago = textoOpcional(d.plazoPago, LIMITES_PEDIDOS.plazoMax);
  if (plazoPago === "largo") return fallo("plazo_invalido");
  const observaciones = textoOpcional(d.observaciones, LIMITES_PEDIDOS.observacionesCotizacionMax, false);
  if (observaciones === "largo") return fallo("observaciones_largas");

  return {
    ok: true,
    datos: {
      drogueria_id: drogueriaId,
      estado: d.estado,
      tipo_oferta: tipoOferta,
      importe,
      desglose,
      plazo_entrega: plazoEntrega,
      plazo_pago: plazoPago,
      observaciones,
    },
  };
}

// --- 3) Adjudicación ---
function validarMontosSur(raw: unknown): Resultado<{ item_id: number; monto_sur: number | null }[] | undefined> {
  if (raw === undefined || raw === null) return { ok: true, datos: undefined };
  if (!Array.isArray(raw) || raw.length > LIMITES_PEDIDOS.itemsMax) return fallo("monto_sur_invalido");
  const vistos = new Set<number>();
  const salida: { item_id: number; monto_sur: number | null }[] = [];
  for (const elem of raw as { itemId?: unknown; montoSur?: unknown }[]) {
    const itemId = enteroPositivo(elem?.itemId);
    const montoSur = decimalPositivo(elem?.montoSur, LIMITES_PEDIDOS.precioMaxExclusive, true);
    if (itemId === null || itemId === "invalido" || vistos.has(itemId) || montoSur === "invalido") {
      return fallo("monto_sur_invalido");
    }
    vistos.add(itemId);
    salida.push({ item_id: itemId, monto_sur: montoSur });
  }
  return { ok: true, datos: salida };
}

export type DatosAdjudicacion = {
  cotizacion_id: number;
  motivo_eleccion: string | null;
  autorizado_por_texto: string | null;
  fecha_autorizacion: string;
  montos_sur?: { item_id: number; monto_sur: number | null }[];
};

export function validarAdjudicacion(
  d: {
    cotizacionId?: unknown;
    motivoEleccion?: unknown;
    autorizadoPorTexto?: unknown;
    fechaAutorizacion?: unknown;
    montosSur?: unknown;
  } | null | undefined,
  requiereMotivo: boolean,
  hoy: string,
): Resultado<DatosAdjudicacion> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  const cotizacionId = enteroPositivo(d.cotizacionId);
  if (cotizacionId === null || cotizacionId === "invalido") return fallo("cotizacion_no_encontrada");

  const motivo = textoOpcional(d.motivoEleccion, LIMITES_PEDIDOS.motivoMax, false);
  if (motivo === "largo") return fallo("motivo_invalido");
  if (requiereMotivo && (!motivo || largo(motivo) < LIMITES_PEDIDOS.motivoMin)) {
    return fallo("motivo_requerido");
  }

  const autorizadoPor = textoOpcional(d.autorizadoPorTexto, LIMITES_PEDIDOS.autorizadoPorMax);
  if (autorizadoPor === "largo") return fallo("autorizado_por_invalido");

  const fechaRes = validarFecha(d.fechaAutorizacion, hoy, false);
  if (!fechaRes.ok) return fechaRes;

  const montosRes = validarMontosSur(d.montosSur);
  if (!montosRes.ok) return montosRes;

  return {
    ok: true,
    datos: {
      cotizacion_id: cotizacionId,
      motivo_eleccion: motivo,
      autorizado_por_texto: autorizadoPor,
      fecha_autorizacion: fechaRes.datos ?? hoy,
      ...(montosRes.datos !== undefined ? { montos_sur: montosRes.datos } : {}),
    },
  };
}

// --- 3 bis) Acuerdo con el médico (sin droguería ni cotización) ---
export type DatosAcuerdoMedico = {
  monto: number;
  detalle: string;
  autorizado_por_texto: string | null;
  fecha_autorizacion: string;
  montos_sur?: { item_id: number; monto_sur: number | null }[];
};

export function validarAcuerdoMedico(
  d: {
    monto?: unknown;
    detalle?: unknown;
    autorizadoPorTexto?: unknown;
    fechaAutorizacion?: unknown;
    montosSur?: unknown;
  } | null | undefined,
  hoy: string,
): Resultado<DatosAcuerdoMedico> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  const monto = decimalPositivo(d.monto, LIMITES_PEDIDOS.precioMaxExclusive, true);
  if (monto === null || monto === "invalido") return fallo("precio_invalido");

  const detalle = textoOpcional(d.detalle, LIMITES_PEDIDOS.motivoMax, false);
  if (detalle === "largo") return fallo("motivo_invalido");
  if (!detalle || largo(detalle) < LIMITES_PEDIDOS.motivoMin) return fallo("motivo_requerido");

  const autorizadoPor = textoOpcional(d.autorizadoPorTexto, LIMITES_PEDIDOS.autorizadoPorMax);
  if (autorizadoPor === "largo") return fallo("autorizado_por_invalido");

  const fechaRes = validarFecha(d.fechaAutorizacion, hoy, false);
  if (!fechaRes.ok) return fechaRes;

  const montosRes = validarMontosSur(d.montosSur);
  if (!montosRes.ok) return montosRes;

  return {
    ok: true,
    datos: {
      monto,
      detalle,
      autorizado_por_texto: autorizadoPor,
      fecha_autorizacion: fechaRes.datos ?? hoy,
      ...(montosRes.datos !== undefined ? { montos_sur: montosRes.datos } : {}),
    },
  };
}

// --- 3 ter) Repartir entre droguerías (una cotización por ítem; el precio lo pone la base) ---
export type DatosReparto = {
  reparto: { item_id: number; cotizacion_id: number }[];
  motivo_eleccion: string | null;
  autorizado_por_texto: string | null;
  fecha_autorizacion: string;
  montos_sur?: { item_id: number; monto_sur: number | null }[];
};

export function validarReparto(
  d: {
    reparto?: unknown;
    motivoEleccion?: unknown;
    autorizadoPorTexto?: unknown;
    fechaAutorizacion?: unknown;
    montosSur?: unknown;
  } | null | undefined,
  hoy: string,
): Resultado<DatosReparto> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  if (!Array.isArray(d.reparto) || d.reparto.length === 0 || d.reparto.length > LIMITES_PEDIDOS.itemsMax) {
    return fallo("desglose_invalido");
  }
  const vistos = new Set<number>();
  const reparto: DatosReparto["reparto"] = [];
  for (const elem of d.reparto as { itemId?: unknown; cotizacionId?: unknown }[]) {
    const itemId = enteroPositivo(elem?.itemId);
    if (itemId === null || itemId === "invalido" || vistos.has(itemId)) return fallo("desglose_invalido");
    const cotizacionId = enteroPositivo(elem.cotizacionId);
    if (cotizacionId === null || cotizacionId === "invalido") return fallo("cotizacion_no_encontrada");
    vistos.add(itemId);
    reparto.push({ item_id: itemId, cotizacion_id: cotizacionId });
  }

  const motivo = textoOpcional(d.motivoEleccion, LIMITES_PEDIDOS.motivoMax, false);
  if (motivo === "largo") return fallo("motivo_invalido");
  const autorizadoPor = textoOpcional(d.autorizadoPorTexto, LIMITES_PEDIDOS.autorizadoPorMax);
  if (autorizadoPor === "largo") return fallo("autorizado_por_invalido");
  const fechaRes = validarFecha(d.fechaAutorizacion, hoy, false);
  if (!fechaRes.ok) return fechaRes;
  const montosRes = validarMontosSur(d.montosSur);
  if (!montosRes.ok) return montosRes;

  return {
    ok: true,
    datos: {
      reparto,
      motivo_eleccion: motivo,
      autorizado_por_texto: autorizadoPor,
      fecha_autorizacion: fechaRes.datos ?? hoy,
      ...(montosRes.datos !== undefined ? { montos_sur: montosRes.datos } : {}),
    },
  };
}

// --- 4) Cambio de estado ---
export function validarCambioEstado(
  d: { desde?: unknown; hacia?: unknown; motivo?: unknown; fecha?: unknown } | null | undefined,
  hoy: string,
): Resultado<{ estado: EstadoPedido; motivo: string | null; fecha: string | null }> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");
  if (!esUno(ESTADOS_PEDIDO, d.desde) || !esUno(ESTADOS_PEDIDO, d.hacia)) return fallo("estado_pedido_invalido");
  if (!puedeTransicionar(d.desde, d.hacia)) return fallo("transicion_invalida");

  const motivo = textoOpcional(d.motivo, LIMITES_PEDIDOS.motivoMax, false);
  if (motivo === "largo") return fallo("motivo_invalido");
  if (d.hacia === "anulado" && (!motivo || largo(motivo) < LIMITES_PEDIDOS.motivoMin)) {
    return fallo("motivo_requerido");
  }

  const fechaRes = validarFecha(d.fecha, hoy, false);
  if (!fechaRes.ok) return fechaRes;

  return { ok: true, datos: { estado: d.hacia, motivo, fecha: fechaRes.datos } };
}

// --- 5) Dispensa ---
export function validarDispensa(
  d: { fecha?: unknown; lugarEntrega?: unknown; observaciones?: unknown } | null | undefined,
  hoy: string,
): Resultado<{ fecha: string; lugarEntrega: string | null; observaciones: string | null }> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");
  const fechaRes = validarFecha(d.fecha, hoy, true);
  if (!fechaRes.ok) return fechaRes;

  const lugarEntrega = textoOpcional(d.lugarEntrega, LIMITES_PEDIDOS.lugarEntregaMax);
  if (lugarEntrega === "largo") return fallo("lugar_entrega_invalido");
  const observaciones = textoOpcional(d.observaciones, LIMITES_PEDIDOS.observacionesPedidoMax, false);
  if (observaciones === "largo") return fallo("observaciones_largas");

  return { ok: true, datos: { fecha: fechaRes.datos!, lugarEntrega, observaciones } };
}

// --- 6) Seguimiento y SUR ---
export function validarSeguimiento(
  d: {
    informadoCoberturas?: unknown;
    facturaRecibida?: unknown;
    surEstado?: unknown;
    tieneSur?: boolean;
    lugarEntrega?: unknown;
    observaciones?: unknown;
    autorizadoPorTexto?: unknown;
    montosSur?: unknown;
  } | null | undefined,
): Resultado<{
  informado_coberturas?: boolean;
  factura_recibida?: boolean;
  sur_estado?: EstadoSurPedido;
  lugar_entrega?: string | null;
  observaciones?: string | null;
  autorizado_por_texto?: string | null;
  montos_sur?: { item_id: number; monto_sur: number | null }[];
}> {
  if (!d || typeof d !== "object") return fallo("datos_invalidos");

  let surEstado: EstadoSurPedido | undefined;
  if (d.surEstado !== undefined && d.surEstado !== null && d.surEstado !== "") {
    if (!esUno(ESTADOS_SUR_PEDIDO, d.surEstado)) return fallo("sur_estado_invalido");
    if (d.surEstado !== "no_aplica" && d.tieneSur === false) return fallo("sin_items_sur");
    surEstado = d.surEstado;
  }

  const lugar = textoOpcional(d.lugarEntrega, LIMITES_PEDIDOS.lugarEntregaMax);
  if (lugar === "largo") return fallo("lugar_entrega_invalido");
  const obs = textoOpcional(d.observaciones, LIMITES_PEDIDOS.observacionesPedidoMax, false);
  if (obs === "largo") return fallo("observaciones_largas");
  const aut = textoOpcional(d.autorizadoPorTexto, LIMITES_PEDIDOS.autorizadoPorMax);
  if (aut === "largo") return fallo("autorizado_por_invalido");

  const montosRes = validarMontosSur(d.montosSur);
  if (!montosRes.ok) return montosRes;

  return {
    ok: true,
    datos: {
      ...(typeof d.informadoCoberturas === "boolean" ? { informado_coberturas: d.informadoCoberturas } : {}),
      ...(typeof d.facturaRecibida === "boolean" ? { factura_recibida: d.facturaRecibida } : {}),
      ...(surEstado !== undefined ? { sur_estado: surEstado } : {}),
      ...(d.lugarEntrega !== undefined ? { lugar_entrega: lugar } : {}),
      ...(d.observaciones !== undefined ? { observaciones: obs } : {}),
      ...(d.autorizadoPorTexto !== undefined ? { autorizado_por_texto: aut } : {}),
      ...(montosRes.datos !== undefined ? { montos_sur: montosRes.datos } : {}),
    },
  };
}

// --- 7) Observaciones rápidas de pedido (incluso históricos cerrados/anulados) ---
export function validarObservacionesPedido(observaciones: unknown): Resultado<string | null> {
  const obs = textoOpcional(observaciones, LIMITES_PEDIDOS.observacionesPedidoMax, false);
  if (obs === "largo") return fallo("observaciones_largas");
  return { ok: true, datos: obs };
}
