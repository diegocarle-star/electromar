import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getCatalogos, type Catalogo, type Droga } from "@/lib/coberturas";
import { MAX_ADJUNTOS_POR_PEDIDO, type MimeAdjunto, type TipoAdjuntoCob } from "@/lib/coberturas/adjuntos";
import { SIN_CONTROL, type ControlItem } from "@/lib/coberturas/control-droga";
import { leerControlDeItems } from "@/lib/coberturas/control-droga-lectura";
import { esUnidadConcentracion, esUnidadDosis, type UnidadConcentracion, type UnidadDosis } from "@/lib/coberturas/dosis";
import { estadoCronicidad } from "@/lib/coberturas/cronicidad";
import type { EstadoCotizacion, EstadoPedido, EstadoSurPedido, TipoEventoPedido, TipoOferta } from "@/lib/coberturas/estados";
import { normalizarEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { nombreVisible } from "@/lib/coberturas/formato";
import { getAfiliadosConPendiente } from "@/lib/coberturas/formularios-lectura";
import { descripcionParaIa } from "@/lib/coberturas/formularios/comparar";
import type { AfiliadoParaIa, CatalogoDrogaIa, MedicacionHabitualParaIa } from "@/lib/coberturas/ia/tipos";
import { huboDispensaReciente } from "@/lib/coberturas/kpis";
import { armarResumenItems } from "@/lib/coberturas/pedidos-vista";
import type { DesgloseItem } from "@/lib/coberturas/sur";
import type { Circuito, EstadoCronicidad } from "@/lib/coberturas/textos";
import { hoyAR } from "@/lib/novedades/fechas";

// Lecturas de pedidos de Coberturas especiales (datos de salud), siempre con
// la sesión de quien mira: RLS deja pasar solo a quien tiene gestiona_coberturas.
// Regla de privacidad: fuera de /coberturas/afiliados/[id], ningún afiliado
// confidencial envía su apellido_nombre real ni su DNI al navegador; siempre
// se resuelven nombreVisible y dni = null acá en el servidor.

const TAMANO_PAGINA = 1000;
const MAXIMO_PAGINAS = 50;

type Pagina = PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>;

async function traerTodo<T>(consulta: string, pedir: (desde: number, hasta: number) => Pagina): Promise<T[]> {
  const todas: T[] = [];
  for (let pagina = 0; pagina < MAXIMO_PAGINAS; pagina++) {
    const desde = pagina * TAMANO_PAGINA;
    const { data, error } = await pedir(desde, desde + TAMANO_PAGINA - 1);
    if (error) throw new Error(`${consulta}: ${error.code ?? "sin_codigo"}`);
    const filas = (data ?? []) as T[];
    todas.push(...filas);
    if (filas.length < TAMANO_PAGINA) return todas;
  }
  throw new Error(`${consulta}: demasiadas_filas`);
}

function sinError<T>(consulta: string, r: { data: T | null; error: { code?: string } | null }): T | null {
  if (r.error) throw new Error(`${consulta}: ${r.error.code ?? "sin_codigo"}`);
  return r.data;
}

function numONulo(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numObligatorio(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parsearDesglose(raw: unknown): DesgloseItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const salida: DesgloseItem[] = [];
  for (const elem of raw) {
    if (!elem || typeof elem !== "object") continue;
    const r = elem as Record<string, unknown>;
    const itemId = numONulo(r.item_id);
    const importe = numONulo(r.importe);
    if (itemId !== null && importe !== null && importe > 0) {
      salida.push({ item_id: itemId, importe });
    }
  }
  return salida.length > 0 ? salida : null;
}

type FilaAfiliadoCortoDb = {
  id: number;
  dni: string;
  apellido_nombre: string;
  es_confidencial: boolean;
  codigo_confidencial: string | null;
};

// --- Datos para /coberturas/pedidos/nuevo ---
export type MedicacionHabitualPedido = {
  id: number;
  drogaId: number | null;
  drogaNombre: string | null;
  descripcion: string;
  cantidadMensual: number | null;
  aplicaSur: boolean;
  // formulario: la autorizó el médico; area: la cargó el área.
  origen: "area" | "formulario";
  envaseCantidad?: number | null;
  envaseUnidad?: UnidadDosis | null;
  concentracionValor?: number | null;
  concentracionUnidad?: UnidadConcentracion | null;
};

export type AfiliadoParaPedido = {
  id: number;
  nombre: string; // código si es confidencial
  dni: string | null; // null si es confidencial
  esConfidencial: boolean;
  ente: string | null;
  entidad: string | null;
  circuito: Circuito;
  lugarRetiro: string | null;
  activo: boolean;
  cronicidadEstado: EstadoCronicidad;
  alertaDispensaReciente: boolean;
  ultimaDispensaFecha: string | null;
  // Hay un formulario esperando al médico (el vigente sigue valiendo hasta su fecha).
  formularioPendiente: boolean;
  medicacion: MedicacionHabitualPedido[];
};

export type DatosNuevoPedidoVista = {
  afiliados: AfiliadoParaPedido[];
  drogas: Droga[];
  hoy: string;
};

type FilaAfiliadoNuevoDb = FilaAfiliadoCortoDb & {
  ente: string | null;
  entidad: string | null;
  circuito: Circuito;
  lugar_retiro: string | null;
  activo: boolean;
  formulario_sin_fecha: boolean;
};

type FilaMedHabitualDb = {
  id: number;
  afiliado_id: number;
  droga_id: number | null;
  descripcion: string;
  cantidad_mensual: number | string | null;
  aplica_sur: boolean;
  origen: "area" | "formulario";
  medicamento?: {
    envase_cantidad: number | string | null;
    envase_unidad: string | null;
    concentracion_valor: number | string | null;
    concentracion_unidad: string | null;
  } | null;
};

export const getDatosNuevoPedido = cache(async (): Promise<DatosNuevoPedidoVista> => {
  const supabase = await createClient();
  const hoy = hoyAR();

  const [afiliados, vigentes, medicaciones, dispensas, pendientes, catalogos] = await Promise.all([
    traerTodo<FilaAfiliadoNuevoDb>("cob_afiliados", (d, h) =>
      supabase
        .from("cob_afiliados")
        .select(
          "id, dni, apellido_nombre, es_confidencial, codigo_confidencial, ente, entidad, circuito, lugar_retiro, activo, formulario_sin_fecha",
        )
        .order("id")
        .range(d, h),
    ),
    traerTodo<{ afiliado_id: number; fecha: string }>("cob_formulario_vigente", (d, h) =>
      supabase.from("cob_formulario_vigente").select("afiliado_id, fecha").order("afiliado_id").range(d, h),
    ),
    traerTodo<FilaMedHabitualDb>("cob_medicacion_habitual", (d, h) =>
      supabase
        .from("cob_medicacion_habitual")
        .select(
          "id, afiliado_id, droga_id, descripcion, cantidad_mensual, aplica_sur, origen, medicamento:cob_formularios_medicamentos(envase_cantidad, envase_unidad, concentracion_valor, concentracion_unidad)",
        )
        .order("id")
        .range(d, h),
    ),
    traerTodo<{ afiliado_id: number; fecha_dispensa: string }>("cob_pedidos_dispensados", (d, h) =>
      supabase
        .from("cob_pedidos")
        .select("afiliado_id, fecha_dispensa")
        .eq("estado", "dispensado")
        .not("fecha_dispensa", "is", null)
        .order("id")
        .range(d, h),
    ),
    // Un extra: si falla, simplemente no hay aviso de pendiente.
    getAfiliadosConPendiente(),
    getCatalogos(),
  ]);

  const conPendiente = new Set(pendientes);
  const drogaDe = new Map(catalogos.drogas.map((d) => [d.id, d]));
  const fechaFormDe = new Map(vigentes.map((v) => [v.afiliado_id, v.fecha]));

  const ultimaDispDe = new Map<number, string>();
  for (const p of dispensas) {
    if (!p.fecha_dispensa || p.fecha_dispensa > hoy) continue;
    const previa = ultimaDispDe.get(p.afiliado_id);
    if (!previa || p.fecha_dispensa > previa) ultimaDispDe.set(p.afiliado_id, p.fecha_dispensa);
  }

  const medDe = new Map<number, MedicacionHabitualPedido[]>();
  for (const m of medicaciones) {
    const droga = m.droga_id !== null ? drogaDe.get(m.droga_id) : undefined;
    const med = m.medicamento ?? null;
    const item: MedicacionHabitualPedido = {
      id: m.id,
      drogaId: m.droga_id,
      drogaNombre: droga ? (droga.presentacion ? `${droga.nombre} (${droga.presentacion})` : droga.nombre) : null,
      descripcion: m.descripcion,
      cantidadMensual: numONulo(m.cantidad_mensual),
      aplicaSur: m.aplica_sur || droga?.recuperoSur === "si",
      origen: m.origen,
      envaseCantidad: med ? numONulo(med.envase_cantidad) : null,
      envaseUnidad: med && esUnidadDosis(med.envase_unidad) ? med.envase_unidad : null,
      concentracionValor: med ? numONulo(med.concentracion_valor) : null,
      concentracionUnidad: med && esUnidadConcentracion(med.concentracion_unidad) ? med.concentracion_unidad : null,
    };
    const lista = medDe.get(m.afiliado_id);
    if (lista) lista.push(item);
    else medDe.set(m.afiliado_id, [item]);
  }

  const salida: AfiliadoParaPedido[] = afiliados
    .map((a) => {
      const ultimaDisp = ultimaDispDe.get(a.id) ?? null;
      return {
        id: a.id,
        nombre: nombreVisible({
          apellidoNombre: a.apellido_nombre,
          esConfidencial: a.es_confidencial,
          codigoConfidencial: a.codigo_confidencial,
        }),
        dni: a.es_confidencial ? null : a.dni,
        esConfidencial: a.es_confidencial,
        ...normalizarEnteEntidad(a.ente, a.entidad),
        circuito: a.circuito,
        lugarRetiro: a.lugar_retiro,
        activo: a.activo,
        cronicidadEstado: estadoCronicidad(fechaFormDe.get(a.id) ?? null, hoy, a.formulario_sin_fecha),
        alertaDispensaReciente: huboDispensaReciente(ultimaDisp, hoy),
        ultimaDispensaFecha: ultimaDisp,
        formularioPendiente: conPendiente.has(a.id),
        medicacion: medDe.get(a.id) ?? [],
      };
    })
    .sort((x, y) => x.nombre.localeCompare(y.nombre, "es") || x.id - y.id);

  const drogasUsadasEnHabitual = new Set(
    medicaciones.map((m) => m.droga_id).filter((id): id is number => id !== null),
  );

  return {
    afiliados: salida,
    drogas: catalogos.drogas.filter((d) => d.activo || drogasUsadasEnHabitual.has(d.id)),
    hoy,
  };
});

// --- Detalle de pedido (/coberturas/pedidos/[id]) ---
export type ItemPedidoDetalle = {
  id: number;
  drogaId: number | null;
  drogaNombre: string | null;
  descripcion: string;
  cantidad: number;
  cantidadTexto: string | null;
  cantidadAutorizada: number | null;
  laboratorio: string | null;
  aplicaSur: boolean;
  montoSur: number | null;
  // Solo en un pedido repartido entre droguerías.
  cotizacionAdjudicadaId: number | null;
  importeAdjudicado: number | null;
  envaseCantidad: number | null;
  envaseUnidad: UnidadDosis | null;
  concentracionValor: number | null;
  concentracionUnidad: UnidadConcentracion | null;
  // El control contra el formulario autorizado, tal como quedó al crear el pedido (sin estado en
  // los importados y los creados antes) y, aparte, cómo está hoy si lo guardado no era "autorizada".
  control: ControlItem;
  controlHoy: ControlItem | null;
};

export type CotizacionDetalle = {
  id: number;
  drogueriaId: number;
  drogueriaNombre: string;
  estado: EstadoCotizacion;
  tipoOferta: TipoOferta;
  importe: number | null;
  desglose: DesgloseItem[] | null;
  plazoEntrega: string | null;
  plazoPago: string | null;
  observaciones: string | null;
  cargadoPorNombre: string | null;
  cargadoEn: string;
  actualizadoEn: string;
};

export type EventoPedidoDetalle = {
  id: number;
  tipo: TipoEventoPedido;
  estadoAnterior: EstadoPedido | null;
  estadoNuevo: EstadoPedido | null;
  detalle: string | null;
  autorNombre: string | null;
  creadoEn: string;
};

export type AdjuntoPedidoDetalle = {
  id: string;
  cotizacionId: number | null;
  tipo: TipoAdjuntoCob;
  mime: MimeAdjunto;
  bytes: number;
  nombre: string;
  cargadoPorNombre: string;
  creadoEn: string;
};

export type DetallePedido = {
  pedido: {
    id: number;
    numero: number;
    afiliadoId: number;
    circuito: Circuito;
    estado: EstadoPedido;
    situacionSss: string | null;
    fechaRecepcion: string;
    fechaPedidoDroguerias: string | null;
    fechaPresupuestos: string | null;
    fechaAutorizacion: string | null;
    fechaDispensa: string | null;
    autorizadoPorTexto: string | null;
    exigeMarca: boolean;
    precioGuia: number | null;
    precioMisValidaciones: number | null;
    drogueriaAdjudicadaId: number | null;
    drogueriaAdjudicada: string | null;
    cotizacionAdjudicadaId: number | null;
    montoAdjudicado: number | null;
    motivoEleccion: string | null;
    acuerdoMedico: boolean;
    adjudicacionRepartida: boolean;
    lugarEntrega: string | null;
    informadoCoberturas: boolean;
    facturaRecibida: boolean;
    surEstado: EstadoSurPedido;
    observaciones: string | null;
    motivoAnulacion: string | null;
    coberturaAuditoria: string | null;
    importado: boolean;
    creadoEn: string;
    actualizadoEn: string;
  };
  afiliado: {
    id: number;
    nombre: string; // código si es confidencial; nombre real solo en ficha
    dni: string | null; // null si es confidencial
    esConfidencial: boolean;
    ente: string | null;
    entidad: string | null;
    activo: boolean;
    cronicidadEstado: EstadoCronicidad;
    alertaCronicidadVencida: boolean;
    alertaDispensaReciente: boolean;
    ultimaDispensaFecha: string | null;
  };
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  eventos: EventoPedidoDetalle[];
  adjuntos: AdjuntoPedidoDetalle[];
  droguerias: Catalogo[];
  hoy: string;
};

const COLUMNAS_PEDIDO_DETALLE =
  "id, numero, afiliado_id, circuito, estado, situacion_sss, fecha_recepcion, fecha_pedido_droguerias, fecha_presupuestos, fecha_autorizacion, fecha_dispensa, autorizado_por_texto, exige_marca, precio_guia, precio_mis_validaciones, drogueria_adjudicada_id, cotizacion_adjudicada_id, monto_adjudicado, motivo_eleccion, acuerdo_medico, adjudicacion_repartida, lugar_entrega, informado_coberturas, factura_recibida, sur_estado, observaciones, motivo_anulacion, cobertura_auditoria, importado, creado_en, actualizado_en";

export async function getDetallePedido(id: number): Promise<DetallePedido | null> {
  const supabase = await createClient();
  const hoy = hoyAR();

  const pedRes = await supabase.from("cob_pedidos").select(COLUMNAS_PEDIDO_DETALLE).eq("id", id).maybeSingle();
  const p = sinError("cob_pedidos", pedRes) as Record<string, unknown> | null;
  if (!p) return null;

  const afiliadoId = p.afiliado_id as number;

  const [itemsRes, cotsRes, eventosRes, adjRes, afRes, formRes, ultimaDispRes, catalogos] = await Promise.all([
    supabase
      .from("cob_pedido_items")
      .select(
        "id, droga_id, descripcion, cantidad, cantidad_texto, cantidad_autorizada, laboratorio, aplica_sur, monto_sur, cotizacion_adjudicada_id, importe_adjudicado, envase_cantidad, envase_unidad, concentracion_valor, concentracion_unidad, control_estado, control_motivo, control_solicitud_id, control_medicamento_id, control_en_pendiente, cobertura_estado, cobertura_dias, cobertura_pedido_anterior_id, cobertura_hasta_anterior",
      )
      .eq("pedido_id", id)
      .order("id")
      .limit(TAMANO_PAGINA),
    supabase
      .from("cob_cotizaciones")
      .select(
        "id, drogueria_id, estado, tipo_oferta, importe, desglose, plazo_entrega, plazo_pago, observaciones, cargado_por_nombre, cargado_en, actualizado_en",
      )
      .eq("pedido_id", id)
      .order("id")
      .limit(TAMANO_PAGINA),
    supabase
      .from("cob_pedido_eventos")
      .select("id, tipo, estado_anterior, estado_nuevo, detalle, autor_nombre, creado_en")
      .eq("pedido_id", id)
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(TAMANO_PAGINA),
    supabase
      .from("cob_adjuntos")
      .select("id, cotizacion_id, tipo, mime, bytes, nombre, cargado_por_nombre, creado_en")
      .eq("pedido_id", id)
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(MAX_ADJUNTOS_POR_PEDIDO),
    supabase
      .from("cob_afiliados")
      .select("id, dni, apellido_nombre, es_confidencial, codigo_confidencial, ente, entidad, activo, formulario_sin_fecha")
      .eq("id", afiliadoId)
      .maybeSingle(),
    supabase.from("cob_formulario_vigente").select("fecha").eq("afiliado_id", afiliadoId).maybeSingle(),
    supabase
      .from("cob_pedidos")
      .select("fecha_dispensa")
      .eq("afiliado_id", afiliadoId)
      .eq("estado", "dispensado")
      .neq("id", id)
      .not("fecha_dispensa", "is", null)
      .lte("fecha_dispensa", hoy)
      .order("fecha_dispensa", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getCatalogos(),
  ]);

  const af = sinError("cob_afiliados", afRes) as (FilaAfiliadoCortoDb & { ente: string | null; entidad: string | null; activo: boolean; formulario_sin_fecha: boolean }) | null;
  if (!af) return null;

  const formVig = sinError("cob_formulario_vigente", formRes) as { fecha: string } | null;
  const ultimaDisp = sinError("cob_pedidos_ultima_dispensa", ultimaDispRes) as { fecha_dispensa: string } | null;

  const drogaDe = new Map(
    catalogos.drogas.map((d) => [d.id, d.presentacion ? `${d.nombre} (${d.presentacion})` : d.nombre]),
  );
  const drogueriaDe = new Map(catalogos.droguerias.map((d) => [d.id, d.nombre]));

  const cronEstado = estadoCronicidad(formVig?.fecha ?? null, hoy, af.formulario_sin_fecha);
  const ultimaFecha = ultimaDisp?.fecha_dispensa ?? null;

  const filasItems = (sinError("cob_pedido_items", itemsRes) ?? []) as Record<string, unknown>[];
  const controlDeItem = await leerControlDeItems(
    afiliadoId,
    filasItems.map((it) => ({
      id: it.id as number,
      drogaId: it.droga_id as number | null,
      descripcion: it.descripcion as string,
      control_estado: it.control_estado,
      control_motivo: it.control_motivo,
      control_solicitud_id: it.control_solicitud_id,
      control_medicamento_id: it.control_medicamento_id,
      control_en_pendiente: it.control_en_pendiente,
      cobertura_estado: it.cobertura_estado,
      cobertura_dias: it.cobertura_dias,
      cobertura_pedido_anterior_id: it.cobertura_pedido_anterior_id,
      cobertura_hasta_anterior: it.cobertura_hasta_anterior,
    })),
  );
  const items = filasItems.map((it) => {
    const drogaId = it.droga_id as number | null;
    return {
      id: it.id as number,
      drogaId,
      drogaNombre: drogaId !== null ? (drogaDe.get(drogaId) ?? null) : null,
      descripcion: it.descripcion as string,
      cantidad: numObligatorio(it.cantidad),
      cantidadTexto: it.cantidad_texto as string | null,
      cantidadAutorizada: numONulo(it.cantidad_autorizada),
      laboratorio: it.laboratorio as string | null,
      aplicaSur: it.aplica_sur as boolean,
      montoSur: numONulo(it.monto_sur),
      cotizacionAdjudicadaId: it.cotizacion_adjudicada_id as number | null,
      importeAdjudicado: numONulo(it.importe_adjudicado),
      envaseCantidad: numONulo(it.envase_cantidad),
      envaseUnidad: esUnidadDosis(it.envase_unidad) ? it.envase_unidad : null,
      concentracionValor: numONulo(it.concentracion_valor),
      concentracionUnidad: esUnidadConcentracion(it.concentracion_unidad) ? it.concentracion_unidad : null,
      control: controlDeItem.get(it.id as number)?.guardado ?? SIN_CONTROL,
      controlHoy: controlDeItem.get(it.id as number)?.hoy ?? null,
    };
  });

  const cotizaciones = ((sinError("cob_cotizaciones", cotsRes) ?? []) as Record<string, unknown>[]).map((c) => ({
    id: c.id as number,
    drogueriaId: c.drogueria_id as number,
    drogueriaNombre: drogueriaDe.get(c.drogueria_id as number) ?? "Droguería",
    estado: c.estado as EstadoCotizacion,
    tipoOferta: c.tipo_oferta as TipoOferta,
    importe: numONulo(c.importe),
    desglose: parsearDesglose(c.desglose),
    plazoEntrega: c.plazo_entrega as string | null,
    plazoPago: c.plazo_pago as string | null,
    observaciones: c.observaciones as string | null,
    cargadoPorNombre: c.cargado_por_nombre as string | null,
    cargadoEn: c.cargado_en as string,
    actualizadoEn: c.actualizado_en as string,
  }));

  const eventos = ((sinError("cob_pedido_eventos", eventosRes) ?? []) as Record<string, unknown>[]).map((ev) => ({
    id: ev.id as number,
    tipo: ev.tipo as TipoEventoPedido,
    estadoAnterior: ev.estado_anterior as EstadoPedido | null,
    estadoNuevo: ev.estado_nuevo as EstadoPedido | null,
    detalle: ev.detalle as string | null,
    autorNombre: ev.autor_nombre as string | null,
    creadoEn: ev.creado_en as string,
  }));

  const adjuntos: AdjuntoPedidoDetalle[] = ((sinError("cob_adjuntos", adjRes) ?? []) as Record<string, unknown>[]).map(
    (adj) => ({
      id: adj.id as string,
      cotizacionId: (adj.cotizacion_id as number | null) ?? null,
      tipo: adj.tipo as TipoAdjuntoCob,
      mime: adj.mime as MimeAdjunto,
      bytes: numObligatorio(adj.bytes),
      nombre: adj.nombre as string,
      cargadoPorNombre: adj.cargado_por_nombre as string,
      creadoEn: adj.creado_en as string,
    }),
  );

  const drogAdjId = p.drogueria_adjudicada_id as number | null;

  return {
    pedido: {
      id: p.id as number,
      numero: p.numero as number,
      afiliadoId,
      circuito: p.circuito as Circuito,
      estado: p.estado as EstadoPedido,
      situacionSss: p.situacion_sss as string | null,
      fechaRecepcion: p.fecha_recepcion as string,
      fechaPedidoDroguerias: p.fecha_pedido_droguerias as string | null,
      fechaPresupuestos: p.fecha_presupuestos as string | null,
      fechaAutorizacion: p.fecha_autorizacion as string | null,
      fechaDispensa: p.fecha_dispensa as string | null,
      autorizadoPorTexto: p.autorizado_por_texto as string | null,
      exigeMarca: p.exige_marca as boolean,
      precioGuia: numONulo(p.precio_guia),
      precioMisValidaciones: numONulo(p.precio_mis_validaciones),
      drogueriaAdjudicadaId: drogAdjId,
      drogueriaAdjudicada: drogAdjId !== null ? (drogueriaDe.get(drogAdjId) ?? null) : null,
      cotizacionAdjudicadaId: p.cotizacion_adjudicada_id as number | null,
      montoAdjudicado: numONulo(p.monto_adjudicado),
      motivoEleccion: p.motivo_eleccion as string | null,
      acuerdoMedico: p.acuerdo_medico === true,
      adjudicacionRepartida: p.adjudicacion_repartida === true,
      lugarEntrega: p.lugar_entrega as string | null,
      informadoCoberturas: p.informado_coberturas as boolean,
      facturaRecibida: p.factura_recibida as boolean,
      surEstado: p.sur_estado as EstadoSurPedido,
      observaciones: p.observaciones as string | null,
      motivoAnulacion: p.motivo_anulacion as string | null,
      coberturaAuditoria: p.cobertura_auditoria as string | null,
      importado: p.importado as boolean,
      creadoEn: p.creado_en as string,
      actualizadoEn: p.actualizado_en as string,
    },
    afiliado: {
      id: af.id,
      nombre: nombreVisible({
        apellidoNombre: af.apellido_nombre,
        esConfidencial: af.es_confidencial,
        codigoConfidencial: af.codigo_confidencial,
      }),
      dni: af.es_confidencial ? null : af.dni,
      esConfidencial: af.es_confidencial,
      ...normalizarEnteEntidad(af.ente, af.entidad),
      activo: af.activo,
      cronicidadEstado: cronEstado,
      alertaCronicidadVencida: cronEstado === "vencido",
      alertaDispensaReciente: huboDispensaReciente(ultimaFecha, hoy),
      ultimaDispensaFecha: ultimaFecha,
    },
    items,
    cotizaciones,
    eventos,
    adjuntos,
    droguerias: catalogos.droguerias,
    hoy,
  };
}

export function aCatalogoDrogaIa(d: Droga): CatalogoDrogaIa {
  return {
    id: d.id,
    nombre: d.nombre,
    presentacion: d.presentacion,
    recuperoSur: d.recuperoSur,
    permiteAlternativo: d.permiteAlternativo,
  };
}

// Contexto 100 % server-only para normalizar recetas localmente (sin enviarlo a Gemini ni al navegador).
export async function getContextoIaReceta(): Promise<{
  hoy: string;
  afiliados: AfiliadoParaIa[];
  drogasCatalogo: CatalogoDrogaIa[];
  medicacionHabitual: MedicacionHabitualParaIa[];
}> {
  const supabase = await createClient();
  const hoy = hoyAR();

  const [afiliados, medicaciones, catalogos] = await Promise.all([
    traerTodo<FilaAfiliadoCortoDb>("cob_afiliados_ia", (d, h) =>
      supabase
        .from("cob_afiliados")
        .select("id, dni, apellido_nombre, es_confidencial, codigo_confidencial")
        .order("id")
        .range(d, h),
    ),
    traerTodo<{
      id: number;
      afiliado_id: number;
      droga_id: number | null;
      descripcion: string;
      cantidad_mensual: number | string | null;
      medicamento: { nombre_generico: string } | null; // solo en las que autorizó el médico
    }>(
      "cob_medicacion_habitual_ia",
      (d, h) =>
        supabase
          .from("cob_medicacion_habitual")
          .select("id, afiliado_id, droga_id, descripcion, cantidad_mensual, medicamento:cob_formularios_medicamentos(nombre_generico)")
          .order("id")
          .range(d, h),
    ),
    getCatalogos(),
  ]);

  return {
    hoy,
    afiliados: afiliados.map((a) => ({
      id: a.id,
      dni: a.dni,
      apellidoNombre: a.es_confidencial ? "" : a.apellido_nombre,
      esConfidencial: a.es_confidencial,
      codigoConfidencial: a.codigo_confidencial,
    })),
    drogasCatalogo: catalogos.drogas.filter((d) => d.activo).map(aCatalogoDrogaIa),
    medicacionHabitual: medicaciones.map((m) => ({
      afiliadoId: m.afiliado_id,
      drogaId: m.droga_id,
      descripcion: descripcionParaIa(m.descripcion, m.medicamento?.nombre_generico ?? null),
      cantidadMensual: numONulo(m.cantidad_mensual),
    })),
  };
}

// --- Últimos pedidos de un afiliado (para /coberturas/afiliados/[id]) ---
export type ResumenPedidoAfiliado = {
  id: number;
  numero: number;
  estado: EstadoPedido;
  fechaRecepcion: string;
  fechaDispensa: string | null;
  resumenItems: string;
  montoAdjudicado: number | null;
  surEstado: EstadoSurPedido;
};

export async function getUltimosPedidosAfiliado(afiliadoId: number): Promise<ResumenPedidoAfiliado[]> {
  const supabase = await createClient();
  const pedRes = await supabase
    .from("cob_pedidos")
    .select("id, numero, estado, fecha_recepcion, fecha_dispensa, monto_adjudicado, sur_estado")
    .eq("afiliado_id", afiliadoId)
    .order("fecha_recepcion", { ascending: false })
    .order("numero", { ascending: false })
    .limit(10);

  const pedidos = (sinError("cob_pedidos_afiliado", pedRes) ?? []) as {
    id: number;
    numero: number;
    estado: EstadoPedido;
    fecha_recepcion: string;
    fecha_dispensa: string | null;
    monto_adjudicado: number | string | null;
    sur_estado: EstadoSurPedido;
  }[];

  if (pedidos.length === 0) return [];
  const ids = pedidos.map((p) => p.id);
  const itemsRes = await supabase
    .from("cob_pedido_items")
    .select("id, pedido_id, descripcion, cantidad, cantidad_texto")
    .in("pedido_id", ids)
    .order("id");
  const items = (sinError("cob_pedido_items_afiliado", itemsRes) ?? []) as {
    id: number;
    pedido_id: number;
    descripcion: string;
    cantidad: number | string;
    cantidad_texto: string | null;
  }[];

  const itemsPorPedido = new Map<number, { descripcion: string; cantidad: number; cantidadTexto: string | null }[]>();
  for (const it of items) {
    const lista = itemsPorPedido.get(it.pedido_id);
    const elem = { descripcion: it.descripcion, cantidad: numObligatorio(it.cantidad), cantidadTexto: it.cantidad_texto };
    if (lista) lista.push(elem);
    else itemsPorPedido.set(it.pedido_id, [elem]);
  }

  return pedidos.map((p) => ({
    id: p.id,
    numero: p.numero,
    estado: p.estado,
    fechaRecepcion: p.fecha_recepcion,
    fechaDispensa: p.fecha_dispensa,
    resumenItems: armarResumenItems(itemsPorPedido.get(p.id) ?? []),
    montoAdjudicado: numONulo(p.monto_adjudicado),
    surEstado: p.sur_estado,
  }));
}
