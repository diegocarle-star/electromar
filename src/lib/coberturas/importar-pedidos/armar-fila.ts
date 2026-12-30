// Arma un pedido importable a partir de UNA fila de una hoja del Excel de cotizaciones.
// Cero I/O. Cada celda con texto termina en un campo propio o en observaciones (con su título).
import type { EstadoPedido } from "../estados";
import { clave } from "../importar/texto";
import { lineasDeComentario } from "./comentarios";
import { agregarCotizaciones, drogueriaUnoSinImporte } from "./cotizaciones";
import { extraerCotizacionesTexto } from "./cotizaciones-texto";
import { detectarGanadora, resolverAdjudicacion, type Adjudicacion } from "./adjudicacion";
import { cuentaComoInformado, extraerLugar, fechasDeEntregado } from "./entrega";
import { resolverEstado, type TextosEstado } from "./estado";
import { resolverFechaDispensa } from "./fecha-dispensa";
import { esCompraIncoherente } from "./fecha-incoherente";
import { consumirFechasGuardadas, leerFechasFila, type FechasFila } from "./fila-fechas";
import { esBloqueo, leerIdentidad, leerMedicacion, type Bloqueo, type Identidad } from "./fila-identidad";
import { armarAfiliado, leerDatosComplementarios, type DatosComplementarios } from "./fila-item";
import { motivoSinCompra, niegaRetiro, ofreceRetiro } from "./frases-seguimiento";
import { leerItems, type ComentariosFila, type ItemsDeFila } from "./items";
import { clasificarEntrega, textosLibres, type EntregaClasificada } from "./fila-textos";
import { CIRCUITO_DE_HOJA, type MapaColumnasPedidos } from "./hojas";
import { crearLibro, unirNotas, type Libro } from "./notas";
import { OBSERVACION_DETALLE_AUSENTE, TEXTOS_ITEMS, observacionFechasDelExcel, observacionSinImporte } from "./textos";
import { hashClaveImportacion, parsearFechaExcel, parsearMontoExcel } from "./parsear";
import { esCeldaFecha, textoCelda } from "./planilla";
import type { Reconocedor } from "./reconocer-drogueria";
import type { CotizacionImportable, PedidoImportable, TipoHojaPedidos, TipoProblemaPedido } from "./tipos";

const MAX_OBSERVACIONES = 2000;
const FASES_ADJUDICADAS: readonly EstadoPedido[] = ["adjudicado", "disponible", "dispensado"];

export type ContextoHoja = {
  tipo: TipoHojaPedidos;
  cols: MapaColumnasPedidos;
  etiquetas: readonly string[];
  hoy: string;
  reconocer: Reconocedor;
};

export type FilaArmada = { pedido: PedidoImportable; avisos: Set<TipoProblemaPedido>; recepcionReal: boolean; medicacion: string };

const textoDe = (celdas: readonly unknown[], idx: number | undefined): string => (idx === undefined ? "" : textoCelda(celdas[idx]));
const celdaDe = (celdas: readonly unknown[], idx: number | undefined): unknown => (idx === undefined ? undefined : celdas[idx]);

// En AUTORIZ DISPENSA (y, con las columnas corridas, en OK DISPENSA - CIERRE) una fecha suelta en
// "dispensa informada" es en realidad la de compra.
function resolverCompra(ctx: ContextoHoja, celdas: readonly unknown[], fechas: FechasFila, avisar: (t: TipoProblemaPedido) => void) {
  const celda = celdaDe(celdas, ctx.cols.dispensaInformada);
  const corre = ctx.tipo === "autoriz_dispensa" || ctx.tipo === "ok_cierre";
  if (!corre || fechas.compra || !esCeldaFecha(celda)) return { compra: fechas.compra, dispensaComoCompra: false };
  const lectura = parsearFechaExcel(celda, ctx.hoy);
  if (lectura.problema) avisar(lectura.problema);
  return { compra: lectura.fecha, dispensaComoCompra: lectura.fecha !== null };
}

type EntradaDispensa = { ctx: ContextoHoja; celdas: readonly unknown[]; entrega: string; usadaComoCompra: boolean };

// La fecha del "ENTREGADO" al afiliado (retirada o entrega) manda; si no sirve siguen las de siempre.
function candidatasDispensa({ ctx, celdas, entrega, usadaComoCompra }: EntradaDispensa): unknown[] {
  const disp = usadaComoCompra ? undefined : celdaDe(celdas, ctx.cols.dispensaInformada);
  const ret = celdaDe(celdas, ctx.cols.medicacionRetirada);
  const entregado = [textoDe(celdas, ctx.cols.medicacionRetirada), entrega].flatMap(fechasDeEntregado);
  if (ctx.tipo === "ok_cierre") return [...entregado, disp, ret, entrega];
  if (ctx.tipo === "autoriz_dispensa") return [...entregado, ret, disp];
  return [celdaDe(celdas, ctx.cols.dispensaInformada)];
}

function leerMontoTotal(ctx: ContextoHoja, celdas: readonly unknown[], avisar: (t: TipoProblemaPedido) => void) {
  const monto = ctx.cols.montoTotal !== undefined ? parsearMontoExcel(celdas[ctx.cols.montoTotal]) : null;
  if (monto?.estado === "invalido") avisar("monto_ilegible");
  return monto?.estado === "ok" ? monto.valor : null;
}

function leerPrecio(celdas: readonly unknown[], idx: number | undefined, avisar: (t: TipoProblemaPedido) => void): number | null {
  if (idx === undefined) return null;
  const monto = parsearMontoExcel(celdas[idx]);
  if (monto.estado === "invalido") avisar("monto_ilegible");
  return monto.estado === "ok" ? monto.valor : null;
}

type Servicios = {
  ctx: ContextoHoja;
  celdas: readonly unknown[];
  libro: Libro;
  avisar: (t: TipoProblemaPedido) => void;
  comentarios: ComentariosFila;
};

// Lo que se lee de la fila antes de decidir su estado.
type Previo = {
  identidad: Identidad;
  items: ItemsDeFila;
  extra: DatosComplementarios;
  fechas: FechasFila;
  compra: string | null;
  dispensaComoCompra: boolean;
  fechaOriginal: string | null;
  // La fecha que entra en importacion_clave: no cambia por leer la compra de otra columna.
  fechaClave: string | null;
  fechaRecepcion: string;
  libres: string[];
  cotizaciones: CotizacionImportable[];
  entrega: EntregaClasificada;
  montoTotal: number | null;
  medicacion: string;
};

function leerPrevio({ ctx, celdas, libro, avisar, comentarios }: Servicios): Previo | Bloqueo {
  const { cols, hoy } = ctx;
  const identidad = leerIdentidad(celdas, cols, avisar);
  if (esBloqueo(identidad)) return identidad;
  const med = leerMedicacion(celdas, cols, identidad.diagnostico, avisar);
  if (esBloqueo(med)) return med;
  libro.consumir(cols.afiliado, cols.diagnostico);
  // Si la medicación se completó con el diagnóstico, lo que decía la celda queda en observaciones.
  if (!med.inferida) libro.consumir(cols.medicacion);
  // Un CUIL de 11 dígitos con verificador inválido no se guarda: queda en observaciones.
  if (identidad.cuil !== null || textoCelda(celdas[cols.cuit]).replace(/\D/g, "").length < 11) libro.consumir(cols.cuit);
  libro.nota("Diagnóstico", identidad.diagnostico);

  const items = leerItems({ celdas, cols, libro, med, comentarios, avisar });
  const extra = leerDatosComplementarios(celdas, cols, libro);
  const fechas = leerFechasFila(celdas, cols, hoy, avisar);
  const { compra, dispensaComoCompra } = resolverCompra(ctx, celdas, fechas, avisar);
  if (fechas.recepcion && compra && esCompraIncoherente(fechas.recepcion, compra)) avisar("fecha_incoherente");
  const fechaOriginal = fechas.recepcion ?? fechas.mail ?? fechas.presupuestos ?? compra ?? fechas.facturadoOsyc;
  if (!fechas.recepcion) avisar("fecha_recepcion_faltante");
  if (items.detalleAusente) avisar("detalle_ausente");
  const compraClave = ctx.tipo === "ok_cierre" ? fechas.compra : compra;
  const fechaClave = fechas.recepcion ?? fechas.mail ?? fechas.presupuestos ?? compraClave ?? fechas.facturadoOsyc;

  const libres = textosLibres(celdas, cols);
  const cotizaciones = agregarCotizaciones(celdas, cols, libro, avisar);
  cotizaciones.push(...extraerCotizacionesTexto(libres, cotizaciones, ctx.reconocer));
  return {
    identidad, items, extra, fechas, compra, dispensaComoCompra, fechaOriginal, fechaClave, libres, cotizaciones,
    fechaRecepcion: fechaOriginal ?? hoy,
    entrega: clasificarEntrega(celdas, cols, libro),
    montoTotal: leerMontoTotal(ctx, celdas, avisar),
    medicacion: med.texto,
  };
}

type Seguimiento = {
  textos: TextosEstado;
  estado: EstadoPedido;
  fechaAdjudicacion: string | null;
  fechaDispensa: string | null;
  adjudicacion: Adjudicacion;
  motivoAnulacion: string | null;
};

function resolverSeguimiento({ ctx, celdas, avisar }: Servicios, p: Previo): Seguimiento {
  const { cols } = ctx;
  const textos: TextosEstado = {
    dispensa: textoDe(celdas, cols.dispensaInformada),
    dispensaEsFecha: esCeldaFecha(celdaDe(celdas, cols.dispensaInformada)),
    retirada: textoDe(celdas, cols.medicacionRetirada),
    retiradaEsFecha: esCeldaFecha(celdaDe(celdas, cols.medicacionRetirada)),
    informado: textoDe(celdas, cols.informadoCoberturas),
    estadoActual: textoDe(celdas, cols.estadoActual),
    entrega: p.entrega.entrega,
    autorizaCompra: textoDe(celdas, cols.autorizaCompra),
    autorizaPresupuesto: textoDe(celdas, cols.autorizaPresupuesto),
  };
  const uno = cols.presupuestos[0];
  const motivoAnulacion = motivoSinCompra(textoDe(celdas, uno?.nombre), [...p.libres, textos.retirada, p.entrega.entrega]);
  if (motivoAnulacion !== null) {
    const adjudicacion: Adjudicacion = { indice: null, monto: null, motivo: null, aviso: null };
    return { textos, estado: "anulado", fechaAdjudicacion: null, fechaDispensa: null, adjudicacion, motivoAnulacion };
  }
  const { estado, fechaAdjudicacion } = resolverEstado({
    tipo: ctx.tipo,
    textos,
    montoTotalOk: p.montoTotal !== null,
    hayCotizaciones: p.cotizaciones.length > 0,
    fechaCompra: p.compra,
    hayFechaPrevia: p.fechas.presupuestos !== null || p.fechas.mail !== null,
  });
  const fechaDispensa =
    estado === "dispensado"
      ? resolverFechaDispensa(
          candidatasDispensa({ ctx, celdas, entrega: p.entrega.entrega, usadaComoCompra: p.dispensaComoCompra }),
          { recepcion: p.fechaRecepcion, compra: p.compra, hoy: ctx.hoy, avisar },
        )
      : null;
  const adjudicacion: Adjudicacion = FASES_ADJUDICADAS.includes(estado)
    ? resolverAdjudicacion(p.cotizaciones, detectarGanadora(p.libres, ctx.reconocer), p.montoTotal, drogueriaUnoSinImporte(celdas, cols))
    : { indice: null, monto: p.montoTotal, motivo: null, aviso: null };
  if (adjudicacion.aviso) avisar(adjudicacion.aviso);
  return { textos, estado, fechaAdjudicacion, fechaDispensa, adjudicacion, motivoAnulacion: null };
}

// Marca como guardadas las columnas de importes y fechas cuyo valor quedó en el pedido.
function consumirImportesYFechas({ ctx, celdas, libro }: Servicios, p: Previo, s: Seguimiento, precios: { guia: number | null; mis: number | null }) {
  const { cols, hoy } = ctx;
  if (precios.guia !== null) libro.consumir(cols.precioGuia);
  if (precios.mis !== null) libro.consumir(cols.precioMisValidaciones);
  if (FASES_ADJUDICADAS.includes(s.estado) && p.montoTotal !== null && s.adjudicacion.monto === p.montoTotal) libro.consumir(cols.montoTotal);
  const guardadas = [p.fechaRecepcion, p.fechas.mail, p.fechas.presupuestos, s.fechaAdjudicacion, s.fechaDispensa];
  consumirFechasGuardadas(libro, celdas, cols, guardadas, hoy);
}

// Lo que alguien tiene que mirar va primero en las observaciones.
function notasParaRevisar(p: Previo, s: Seguimiento, avisos: ReadonlySet<TipoProblemaPedido>, detalleAuditoria: string): string[] {
  const notas: string[] = [];
  const { sinImporte, monto } = s.adjudicacion;
  if (sinImporte && monto === null) notas.push(observacionSinImporte(sinImporte));
  if (p.items.detalleAusente) notas.push(OBSERVACION_DETALLE_AUSENTE);
  if (avisos.has("fecha_incoherente") && p.fechas.recepcion && p.compra) notas.push(observacionFechasDelExcel(p.fechas.recepcion, p.compra));
  if (detalleAuditoria !== "") notas.push(`${TEXTOS_ITEMS.detalleAuditoria}: ${detalleAuditoria}`);
  return notas;
}

// Los comentarios que no se convirtieron en ítems van a observaciones con la etiqueta de su
// columna. El de la cantidad autorizada se devuelve aparte para que quede entre las primeras.
function anotarComentarios({ ctx, libro, comentarios }: Servicios, p: Previo): string {
  let detalleAuditoria = "";
  for (const [columna, texto] of Object.entries(comentarios)) {
    const indice = Number(columna);
    const cuerpo = lineasDeComentario(texto).join(" / ");
    if (indice === ctx.cols.cantidadAutorizada) detalleAuditoria = cuerpo;
    else if (indice !== ctx.cols.medicacion || !p.items.comentarioUsado) libro.nota(ctx.etiquetas[indice] ?? `Columna ${indice + 1}`, cuerpo);
  }
  return detalleAuditoria;
}

export function armarFila(
  celdas: readonly unknown[],
  ctx: ContextoHoja,
  ocurrencias: Map<string, number>,
  comentarios: ComentariosFila = {},
): FilaArmada | Bloqueo {
  const avisos = new Set<TipoProblemaPedido>();
  const avisar = (t: TipoProblemaPedido) => void avisos.add(t);
  const libro = crearLibro(celdas, ctx.etiquetas);
  const servicios: Servicios = { ctx, celdas, libro, avisar, comentarios };

  const previo = leerPrevio(servicios);
  if (esBloqueo(previo)) return previo;
  const seguimiento = resolverSeguimiento(servicios, previo);
  const precioGuia = leerPrecio(celdas, ctx.cols.precioGuia, avisar);
  const precioMis = leerPrecio(celdas, ctx.cols.precioMisValidaciones, avisar);
  consumirImportesYFechas(servicios, previo, seguimiento, { guia: precioGuia, mis: precioMis });

  const detalleAuditoria = anotarComentarios(servicios, previo);
  libro.sueltas();
  const revisar = notasParaRevisar(previo, seguimiento, avisos, detalleAuditoria);
  const observaciones = unirNotas([...revisar, ...libro.notas()], MAX_OBSERVACIONES);
  if (observaciones.recortado) avisar("texto_largo");

  const claveFecha = previo.fechaClave ?? "sin-fecha";
  const firma = `${ctx.tipo}|${previo.identidad.dni}|${claveFecha}|${clave(previo.medicacion)}`;
  const ocurrencia = (ocurrencias.get(firma) ?? 0) + 1;
  ocurrencias.set(firma, ocurrencia);

  const pedido = ensamblarPedido(servicios, previo, seguimiento, {
    importacionClave: hashClaveImportacion(ctx.tipo, previo.identidad.dni, claveFecha, previo.medicacion, ocurrencia),
    precioGuia,
    precioMis,
    observaciones: observaciones.texto,
  });
  return { pedido, avisos, recepcionReal: previo.fechas.recepcion !== null, medicacion: previo.medicacion };
}

type Cierre = { importacionClave: string; precioGuia: number | null; precioMis: number | null; observaciones: string | null };

function ensamblarPedido({ ctx, celdas }: Servicios, p: Previo, s: Seguimiento, c: Cierre): PedidoImportable {
  const circuito = CIRCUITO_DE_HOJA[ctx.tipo];
  const informado = ctx.tipo === "autoriz_dispensa" && ofreceRetiro(s.textos.informado) ? s.textos.informado : "";
  const lugares = [s.textos.dispensaEsFecha ? "" : s.textos.dispensa, p.entrega.entrega, s.textos.retirada, s.textos.estadoActual, informado]
    .filter((t) => !niegaRetiro(t));
  const [item, ...adicionales] = p.items.items;
  return {
    importacion_clave: c.importacionClave,
    dni: p.identidad.dni,
    afiliado: armarAfiliado(
      {
        cuil: p.identidad.cuil,
        apellido_nombre: p.identidad.nombre,
        es_confidencial: p.identidad.esConfidencial,
        codigo_confidencial: p.identidad.codigoConfidencial,
        circuito,
      },
      p.extra,
    ),
    circuito,
    estado: s.estado,
    situacion_sss: p.extra.situacionSss,
    fecha_recepcion: p.fechaRecepcion,
    fecha_pedido_droguerias: p.fechas.mail,
    fecha_presupuestos: p.fechas.presupuestos,
    fecha_autorizacion: s.fechaAdjudicacion,
    fecha_dispensa: s.fechaDispensa,
    autorizado_por_texto: p.extra.autorizadoPor,
    exige_marca: false,
    precio_guia: c.precioGuia,
    precio_mis_validaciones: c.precioMis,
    monto_adjudicado: s.adjudicacion.monto,
    cotizacion_adjudicada_indice: s.adjudicacion.indice,
    motivo_eleccion: s.adjudicacion.motivo,
    lugar_entrega: extraerLugar(lugares),
    informado_coberturas: cuentaComoInformado(textoDe(celdas, ctx.cols.informadoCoberturas)),
    factura_recibida: p.fechas.facturadoOsyc !== null || p.entrega.hayFacturacion,
    observaciones: c.observaciones,
    cobertura_auditoria: p.items.cobertura,
    ...(s.motivoAnulacion === null ? {} : { motivo_anulacion: s.motivoAnulacion }),
    item,
    ...(adicionales.length === 0 ? {} : { items_adicionales: adicionales }),
    cotizaciones: p.cotizaciones,
  };
}
