// Pruebas de la lógica pura de pedidos, cotizaciones, compulsa, recupero SUR,
// KPIs y validaciones de Coberturas especiales (Etapa 2). Sin base ni red.
// Todos los datos son inventados.
import {
  CLASE_ESTADO_PEDIDO,
  ESTADOS_COTIZACION,
  ESTADOS_PEDIDO,
  ESTADOS_SUR_PEDIDO,
  ESTADOS_TERMINALES,
  esEstadoTerminal,
  esPedidoSoloLectura,
  NOMBRE_ESTADO_COTIZACION,
  NOMBRE_ESTADO_PEDIDO,
  NOMBRE_ESTADO_SUR,
  NOMBRE_EVENTO_PEDIDO,
  NOMBRE_TIPO_OFERTA,
  puedeAdjudicar,
  puedeCotizar,
  puedeDispensar,
  puedeEditarSeguimiento,
  puedeTransicionar,
  TIPOS_EVENTO_PEDIDO,
  TIPOS_OFERTA,
  transicionesPermitidas,
} from "./estados";
import {
  compararCotizaciones,
  cotizacionParaAdjudicar,
  esCotizacionAdjudicable,
  requiereMotivoEleccion,
  ahorroDelAcuerdo,
  type CotizacionCompulsa,
} from "./compulsa";
import { itemsSurSinMonto, precargarMontosSur, resumenSur, tieneItemsSur, totalRecuperableSur } from "./sur";
import { diasHastaCompra, diasHastaDispensa, huboDispensaReciente, resumenKpis } from "./kpis";
import {
  codigoDeErrorPedido,
  ERRORES_PEDIDOS,
  mensajeDeErrorPedido,
  mensajeParaAcuerdo,
  TEXTOS_PEDIDOS,
} from "./pedidos-textos";
import {
  LIMITES_PEDIDOS,
  validarAcuerdoMedico,
  validarAdjudicacion,
  validarCambioEstado,
  validarCotizacion,
  validarDispensa,
  validarNuevoPedido,
  validarObservacionesPedido,
  validarReparto,
  validarSeguimiento,
} from "./pedidos-validar";
import { rutaVolverCoberturas } from "./validar";
import {
  armarResumenItems,
  contarPedidosPorEstado,
  filasPedidosParaExcel,
  FILTROS_PEDIDOS_VACIOS,
  filtrarPedidos,
  formatoFechaHoraAR,
  formatoMoneda,
  type FilaPedidoBandeja,
} from "./pedidos-vista";
import { ERRORES_COBERTURAS, TEXTOS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- estados y transiciones ---
check(ESTADOS_PEDIDO.length === 7 && ESTADOS_TERMINALES.length === 2, "7 estados de pedido y 2 terminales");
check(ESTADOS_PEDIDO.every((e) => NOMBRE_ESTADO_PEDIDO[e] && CLASE_ESTADO_PEDIDO[e]), "etiquetas y clases para los 7 estados");
check(ESTADOS_COTIZACION.every((e) => NOMBRE_ESTADO_COTIZACION[e]), "etiquetas de cotización");
check(TIPOS_OFERTA.every((t) => NOMBRE_TIPO_OFERTA[t]), "etiquetas de tipo de oferta");
check(ESTADOS_SUR_PEDIDO.every((s) => NOMBRE_ESTADO_SUR[s]), "etiquetas de estado SUR");
check(TIPOS_EVENTO_PEDIDO.every((t) => NOMBRE_EVENTO_PEDIDO[t]), "etiquetas de eventos");

check(!esEstadoTerminal("disponible") && esEstadoTerminal("dispensado") && esEstadoTerminal("anulado"), "solo dispensado y anulado son terminales");
check(
  esPedidoSoloLectura({ estado: "dispensado", importado: true }) &&
    esPedidoSoloLectura({ estado: "anulado", importado: true }) &&
    !esPedidoSoloLectura({ estado: "en_cotizacion", importado: true }) &&
    !esPedidoSoloLectura({ estado: "dispensado", importado: false }),
  "solo lectura únicamente para importados terminales (dispensado o anulado)",
);

check(puedeTransicionar("recibida", "en_cotizacion") && puedeTransicionar("recibida", "anulado"), "recibida -> en_cotizacion o anulado");
check(!puedeTransicionar("recibida", "adjudicado") && !puedeTransicionar("recibida", "dispensado"), "recibida no salta directo a adjudicado ni dispensado");
check(
  puedeTransicionar("en_cotizacion", "en_autorizacion") &&
    puedeTransicionar("en_cotizacion", "recibida") &&
    puedeTransicionar("en_autorizacion", "en_cotizacion"),
  "vaivén entre recibida, en_cotizacion y en_autorizacion",
);
check(!puedeTransicionar("en_cotizacion", "adjudicado") && !puedeTransicionar("en_autorizacion", "dispensado"), "adjudicar y dispensar tienen sus RPC");
check(puedeTransicionar("adjudicado", "disponible") && puedeTransicionar("disponible", "adjudicado"), "adjudicado <-> disponible");
check(
  transicionesPermitidas("dispensado").length === 0 &&
    transicionesPermitidas("anulado").length === 0 &&
    !puedeTransicionar("dispensado", "anulado") &&
    !puedeTransicionar("anulado", "recibida"),
  "los estados terminales no salen por transición",
);
check(puedeCotizar("recibida") && puedeCotizar("en_cotizacion") && puedeCotizar("en_autorizacion") && !puedeCotizar("adjudicado"), "puedeCotizar");
check(puedeAdjudicar("en_cotizacion") && puedeAdjudicar("en_autorizacion") && !puedeAdjudicar("recibida") && !puedeAdjudicar("disponible"), "puedeAdjudicar");
check(puedeDispensar("adjudicado") && puedeDispensar("disponible") && !puedeDispensar("en_autorizacion") && !puedeDispensar("dispensado"), "puedeDispensar");
check(puedeEditarSeguimiento("dispensado") && !puedeEditarSeguimiento("anulado"), "seguimiento se edita salvo anulado");

// --- compulsa ---
const cot = (extra: Partial<CotizacionCompulsa> = {}): CotizacionCompulsa => ({
  id: 1,
  drogueriaId: 10,
  drogueriaNombre: "Droguería Inventada",
  estado: "completa",
  tipoOferta: "marca",
  importe: 100000,
  ...extra,
});

const listaCots: CotizacionCompulsa[] = [
  cot({ id: 1, drogueriaId: 1, estado: "parcial", importe: 50000 }),
  cot({ id: 2, drogueriaId: 2, estado: "completa", tipoOferta: "alternativo", importe: 80000 }),
  cot({ id: 3, drogueriaId: 3, estado: "completa", tipoOferta: "marca", importe: 95000 }),
  cot({ id: 4, drogueriaId: 4, estado: "completa", tipoOferta: "marca", importe: 95000 }),
  cot({ id: 5, drogueriaId: 5, estado: "no_cotiza", importe: null }),
];

const resLibre = compararCotizaciones(listaCots, { exigeMarca: false, precioGuia: 120000 });
check(resLibre.mejorOferta?.id === 2, "compulsa: sin exigir marca gana la completa más barata (alternativo 80k)");
check(resLibre.completasElegibles.map((c) => c.id).join() === "2,3,4", "compulsa: completas ordenadas por importe e id");
check(resLibre.parcialesElegibles.map((c) => c.id).join() === "1", "compulsa: parciales aparte aunque sean más baratas");
check(resLibre.noCotizan.map((c) => c.id).join() === "5", "compulsa: no_cotiza aparte");
check(resLibre.excluidasPorMarca.length === 0, "compulsa: sin exigir marca no excluye alternativas");
check(resLibre.ahorroVsGuia === 40000 && resLibre.porcentajeAhorroVsGuia === 33.3, "compulsa: ahorro y porcentaje vs precio guía");

const resMarca = compararCotizaciones(listaCots, { exigeMarca: true, precioGuia: 90000 });
check(resMarca.mejorOferta?.id === 3, "compulsa con exigeMarca: excluye alternativo y desempata 95k por menor id");
check(resMarca.excluidasPorMarca.map((c) => c.id).join() === "2", "compulsa con exigeMarca: alternativo va a excluidasPorMarca");
check(resMarca.ahorroVsGuia === -5000, "compulsa: diferencia negativa si supera el precio guía");

const soloParcial = compararCotizaciones([cot({ id: 9, estado: "parcial", importe: 40000 })]);
check(soloParcial.mejorOferta === null && soloParcial.ahorroVsGuia === null && soloParcial.porcentajeAhorroVsGuia === null,
  "compulsa: una parcial nunca gana automáticamente");

check(esCotizacionAdjudicable(listaCots[1], false) && !esCotizacionAdjudicable(listaCots[1], true), "adjudicable respeta exigeMarca");
check(!esCotizacionAdjudicable(listaCots[4], false), "no_cotiza nunca es adjudicable");

check(!requiereMotivoEleccion(listaCots[1], listaCots, false), "elegir la mejor completa no requiere motivo");
check(requiereMotivoEleccion(listaCots[2], listaCots, false), "elegir una más cara sí requiere motivo");
check(!requiereMotivoEleccion(listaCots[3], listaCots, true), "con empate en el mínimo de marca, cualquiera de las mínimas no requiere motivo");
check(requiereMotivoEleccion(listaCots[0], listaCots, true), "elegir una parcial siempre requiere motivo aunque sea más barata");

// Cotización que muestra el formulario: la mejor del momento, salvo que la persona haya elegido otra.
const primera = cot({ id: 21, importe: 90000 });
const masBarata = cot({ id: 22, drogueriaId: 2, importe: 70000 });
const parcialSola = cot({ id: 23, drogueriaId: 3, estado: "parcial", importe: 40000 });
check(cotizacionParaAdjudicar([primera], false, null)?.id === 21, "por defecto: con una sola cotización, esa");
check(cotizacionParaAdjudicar([primera, masBarata], false, null)?.id === 22, "por defecto: al cargar una más barata pasa a ser la elegida");
check(cotizacionParaAdjudicar([primera, masBarata], false, 21)?.id === 21, "por defecto: respeta la que eligió la persona");
check(cotizacionParaAdjudicar([masBarata], false, 21)?.id === 22, "por defecto: si la elegida ya no está, vuelve a la mejor");
check(cotizacionParaAdjudicar([primera, cot({ id: 24, tipoOferta: "alternativo", importe: 10000 })], true, 24)?.id === 21,
  "por defecto: con marca exigida nunca queda un alternativo");
check(cotizacionParaAdjudicar([parcialSola], false, null)?.id === 23 && cotizacionParaAdjudicar([parcialSola, primera], false, null)?.id === 21,
  "por defecto: una parcial solo queda si no hay completas");
check(cotizacionParaAdjudicar([listaCots[4]], false, null) === null, "por defecto: sin ofertas elegibles no hay ninguna");

// --- sur ---
const itemsBase = [
  { id: 101, aplicaSur: true, montoSur: 15000.5 },
  { id: 102, aplicaSur: true, montoSur: null },
  { id: 103, aplicaSur: false, montoSur: 99999 }, // defensivo: si no aplica_sur, no suma
  { id: 104, aplicaSur: true, montoSur: 25000.25 },
];
check(totalRecuperableSur(itemsBase) === 40000.75, "sur: suma solo ítems con aplicaSur");
check(tieneItemsSur(itemsBase) && !tieneItemsSur([{ id: 1, aplicaSur: false, montoSur: null }]), "tieneItemsSur");
check(itemsSurSinMonto(itemsBase).map((i) => i.id).join() === "102", "itemsSurSinMonto detecta ítems SUR sin monto");
const precarga = precargarMontosSur(itemsBase, [
  { item_id: 101, importe: 1000 }, // ya tiene montoSur -> no pisa
  { item_id: 102, importe: 32000.4 }, // aplicaSur y sin monto -> precarga
  { item_id: 103, importe: 5000 }, // no aplicaSur -> ignora
  { item_id: 999, importe: 8000 }, // inexistente -> ignora
]);
check(precarga[102] === 32000.4 && precarga[101] === undefined && precarga[103] === undefined, "precargarMontosSur precarga solo SUR vacíos");
check(precargarMontosSur([{ id: 102, aplicaSur: true, montoSur: null }], [{ item_id: 102, importe: 0.004 }])[102] === undefined,
  "precargarMontosSur ignora importes que redondeados dan 0");

const rSur = resumenSur([
  { estado: "adjudicado", surEstado: "pendiente", items: [{ aplicaSur: true, montoSur: 10000 }] },
  { estado: "dispensado", surEstado: "presentado", items: [{ aplicaSur: true, montoSur: 20000 }] },
  { estado: "dispensado", surEstado: "cobrado", items: [{ aplicaSur: true, montoSur: 30000 }] },
  { estado: "anulado", surEstado: "pendiente", items: [{ aplicaSur: true, montoSur: 50000 }] },
]);
check(rSur.pendiente.cantidad === 1 && rSur.pendiente.monto === 10000 && rSur.cobrado.monto === 30000 && rSur.totalRecuperable === 60000,
  "resumenSur excluye anulados y totaliza por estado");

// --- kpis ---
check(diasHastaCompra({ fechaRecepcion: "2026-11-01", fechaAutorizacion: "2026-11-01" }) === 0, "kpis: mismo día = 0");
check(diasHastaCompra({ fechaRecepcion: "2026-11-01", fechaAutorizacion: "2026-11-06" }) === 5, "kpis: 5 días hasta compra");
check(diasHastaCompra({ fechaRecepcion: "2026-11-10", fechaAutorizacion: "2026-11-01" }) === null, "kpis: fecha anterior da null");
check(diasHastaDispensa({ fechaRecepcion: "2026-11-01", fechaDispensa: "2026-11-16" }) === 15, "kpis: 15 días hasta dispensa");
check(diasHastaDispensa({ fechaRecepcion: "2026-11-01", fechaDispensa: null }) === null, "kpis: sin dispensa da null");

check(huboDispensaReciente("2026-12-02", "2026-12-02"), "dispensa hoy cuenta como reciente");
check(huboDispensaReciente("2026-11-02", "2026-12-02"), "dispensa hace exactamente 30 días cuenta como reciente");
check(!huboDispensaReciente("2026-11-01", "2026-12-02"), "dispensa hace 31 días ya no cuenta");
check(!huboDispensaReciente("2026-12-03", "2026-12-02"), "dispensa futura no cuenta");
check(!huboDispensaReciente(null, "2026-12-02"), "sin dispensa previa es false");

const kpis = resumenKpis([
  { estado: "dispensado", fechaRecepcion: "2026-11-01", fechaAutorizacion: "2026-11-05", fechaDispensa: "2026-11-11", precioGuia: 100000, montoAdjudicado: 85000 },
  { estado: "dispensado", fechaRecepcion: "2026-11-10", fechaAutorizacion: "2026-11-13", fechaDispensa: "2026-11-23", precioGuia: 50000, montoAdjudicado: 45000 },
  { estado: "anulado", fechaRecepcion: "2026-11-01", fechaAutorizacion: "2026-11-02", fechaDispensa: "2026-11-03", precioGuia: 999999, montoAdjudicado: 1 },
]);
check(kpis.activos === 2 && kpis.dispensados === 2 && kpis.promedioDiasCompra === 3.5 && kpis.promedioDiasDispensa === 11.5 && kpis.ahorroTotalVsGuia === 20000,
  "resumenKpis calcula promedios y ahorro excluyendo anulados");
const kpisVacio = resumenKpis([]);
check(kpisVacio.promedioDiasCompra === null && kpisVacio.promedioDiasDispensa === null && kpisVacio.ahorroTotalVsGuia === 0, "resumenKpis vacío");

// --- validaciones ---
const pedOk = validarNuevoPedido(
  {
    afiliadoId: 12,
    circuito: "estandar",
    fechaRecepcion: "2026-12-02",
    situacionSss: "SI - TIT - RG",
    exigeMarca: false,
    precioGuia: "120000,50",
    precioMisValidaciones: "",
    lugarEntrega: "Farmacia central",
    observaciones: "",
    items: [{ drogaId: 3, descripcion: "Droga Inventada 100 mg", cantidad: "2", cantidadAutorizada: "", laboratorio: "Lab Ficticio", aplicaSur: true }],
  },
  "2026-12-02",
);
check(pedOk.ok && pedOk.datos.precio_guia === 120000.5 && pedOk.datos.items[0].cantidad === 2, "validarNuevoPedido válido");
check(!validarNuevoPedido({ afiliadoId: 12, circuito: "estandar", fechaRecepcion: "2026-12-02", items: [] }, "2026-12-02").ok,
  "validarNuevoPedido rechaza sin ítems");
const pedFechaFija = validarNuevoPedido(
  { afiliadoId: 12, circuito: "estandar", fechaRecepcion: "2024-05-01", items: [{ descripcion: "Droga", cantidad: "1" }] },
  "2026-12-02",
);
check(pedFechaFija.ok && pedFechaFija.datos.fecha_recepcion === "2026-12-02",
  "validarNuevoPedido fija fecha_recepcion siempre en hoy (ignora fechas viejas o futuras)");
const cantAlta = validarNuevoPedido({
  afiliadoId: 12,
  circuito: "estandar",
  fechaRecepcion: "2026-12-02",
  items: [{ descripcion: "Droga", cantidad: "10001" }],
}, "2026-12-02");
check(!cantAlta.ok && cantAlta.error === ERRORES_PEDIDOS.cantidad_item_invalida, "validarNuevoPedido rechaza cantidad mayor a 10000 con su mensaje propio");
check(!validarNuevoPedido({
  afiliadoId: true,
  circuito: "estandar",
  fechaRecepcion: "2026-12-02",
  items: [{ descripcion: "Droga", cantidad: "1" }],
}, "2026-12-02").ok, "validarNuevoPedido rechaza afiliadoId booleano");

const cotOk = validarCotizacion({
  drogueriaId: 4,
  estado: "completa",
  tipoOferta: "marca",
  importe: "95000.25",
  desglose: [{ itemId: 101, importe: "95000.25" }],
  plazoEntrega: "48 hs",
  plazoPago: "30 días",
  observaciones: "",
});
check(cotOk.ok && cotOk.datos.importe === 95000.25 && cotOk.datos.desglose?.[0].item_id === 101, "validarCotizacion completa válida");
const cotVacia = validarCotizacion({ drogueriaId: 4, estado: "completa", tipoOferta: "  ", importe: "500" });
check(cotVacia.ok && cotVacia.datos.tipo_oferta === "marca", "validarCotizacion: tipoOferta vacío queda como marca (como SQL)");
check(validarCotizacion({ drogueriaId: 4, estado: "no_cotiza", tipoOferta: "marca", importe: "" }).ok, "validarCotizacion no_cotiza sin importe");
check(!validarCotizacion({ drogueriaId: 4, estado: "no_cotiza", tipoOferta: "marca", importe: "100" }).ok, "validarCotizacion no_cotiza con importe falla");
check(!validarCotizacion({ drogueriaId: 4, estado: "completa", tipoOferta: "marca", importe: "" }).ok, "validarCotizacion completa sin importe falla");
check(!validarCotizacion({
  drogueriaId: 4,
  estado: "completa",
  tipoOferta: "marca",
  importe: "1000",
  desglose: [{ itemId: 101, importe: "500" }, { itemId: 101, importe: "500" }],
}).ok, "validarCotizacion rechaza itemId repetido en desglose");

check(!validarAdjudicacion({ cotizacionId: 1, motivoEleccion: "ok", fechaAutorizacion: "2026-12-02" }, true, "2026-12-02").ok,
  "validarAdjudicacion exige motivo de al menos 3 caracteres cuando hace falta");
check(validarAdjudicacion({ cotizacionId: 1, motivoEleccion: "", fechaAutorizacion: "2026-12-02" }, false, "2026-12-02").ok,
  "validarAdjudicacion sin motivo cuando no es obligatorio");
check(!validarAdjudicacion({ cotizacionId: 1, motivoEleccion: "Más barata", fechaAutorizacion: "2026-12-03" }, false, "2026-12-02").ok,
  "validarAdjudicacion rechaza fecha futura");

check(!validarCambioEstado({ desde: "recibida", hacia: "anulado", motivo: "no" }, "2026-12-02").ok, "anular exige motivo >= 3");
check(validarCambioEstado({ desde: "recibida", hacia: "anulado", motivo: "Receta duplicada" }, "2026-12-02").ok, "anular válido");
check(!validarCambioEstado({ desde: "recibida", hacia: "dispensado", motivo: "" }, "2026-12-02").ok, "transición inválida rechazada");

check(!validarDispensa({ fecha: "", lugarEntrega: "" }, "2026-12-02").ok, "dispensa sin fecha falla");
check(!validarDispensa({ fecha: "2026-12-03", lugarEntrega: "" }, "2026-12-02").ok, "dispensa futura falla");
check(validarDispensa({ fecha: "2026-12-02", lugarEntrega: "Farmacia" }, "2026-12-02").ok, "dispensa válida");

check(!validarSeguimiento({ surEstado: "presentado", tieneSur: false }).ok, "seguimiento rechaza SUR != no_aplica si no hay ítems SUR");
check(validarSeguimiento({ surEstado: "presentado", tieneSur: true, informadoCoberturas: true, facturaRecibida: false }).ok, "seguimiento válido");
check(!validarSeguimiento({ surEstado: "no_aplica", tieneSur: false, montosSur: [{ itemId: 1, montoSur: "0" }] }).ok, "seguimiento rechaza monto SUR 0");

const obsOk = validarObservacionesPedido("  Nota 1\nNota 2  ");
const obsVacia = validarObservacionesPedido("   ");
const obsLarga = validarObservacionesPedido("a".repeat(2001));
check(
  obsOk.ok && obsOk.datos === "Nota 1\nNota 2" && obsVacia.ok && obsVacia.datos === null && !obsLarga.ok,
  "validarObservacionesPedido acepta multilínea, limpia vacíos a null y rechaza > 2000 caracteres",
);
check(
  rutaVolverCoberturas("/coberturas") === "/coberturas" &&
    rutaVolverCoberturas("/coberturas/pedidos/42") === "/coberturas/pedidos/42" &&
    rutaVolverCoberturas("/coberturas/pedidos/nuevo?afiliado=7") === "/coberturas/pedidos/nuevo?afiliado=7" &&
    rutaVolverCoberturas("https://evil.com") === null &&
    rutaVolverCoberturas("//evil.com/coberturas") === null &&
    rutaVolverCoberturas("/coberturas-trucho") === null &&
    rutaVolverCoberturas("/admin") === null,
  "rutaVolverCoberturas acepta solo rutas internas de /coberturas y bloquea open-redirect",
);

// --- textos y códigos de error ---
const CODIGOS_NUEVOS = [
  "pedido_no_encontrado", "pedido_solo_lectura", "pedido_no_editable", "items_requeridos",
  "cantidad_item_invalida", "situacion_sss_invalida", "lugar_entrega_invalido", "observaciones_largas",
  "laboratorio_invalido", "cotizacion_estado_invalido", "tipo_oferta_invalido", "importe_invalido",
  "desglose_invalido", "plazo_invalido", "cotizacion_no_encontrada", "cotizacion_no_adjudicable",
  "alternativo_no_permitido", "motivo_requerido", "motivo_invalido", "autorizado_por_invalido",
  "monto_sur_invalido", "estado_pedido_invalido", "transicion_invalida", "sur_estado_invalido",
  "sin_items_sur", "acuerdo_sin_cotizaciones",
];
check(CODIGOS_NUEVOS.every((c) => ERRORES_PEDIDOS[c]), "hay texto para cada código nuevo de pedidos");
check(Object.keys(ERRORES_PEDIDOS).every((c) => CODIGOS_NUEVOS.includes(c)), "no sobran códigos en ERRORES_PEDIDOS");
const todosCodigos = [...Object.keys(ERRORES_COBERTURAS), ...Object.keys(ERRORES_PEDIDOS)];
check(
  todosCodigos.every((a) => todosCodigos.every((b) => a === b || !b.includes(a))),
  "ningún código entre etapa 1 y pedidos está contenido en otro",
);
check(codigoDeErrorPedido("P0001: transicion_invalida") === "transicion_invalida", "codigoDeErrorPedido detecta código de pedidos");
check(codigoDeErrorPedido("P0001: no_autorizado") === "no_autorizado", "codigoDeErrorPedido detecta código general");
check(mensajeDeErrorPedido("P0001: motivo_requerido") === ERRORES_PEDIDOS.motivo_requerido, "mensajeDeErrorPedido traduce");
check(mensajeDeErrorPedido("desconocido").length > 0 && TEXTOS_PEDIDOS.titulo.length > 0 && LIMITES_PEDIDOS.itemsMax === 50,
  "mensajes genéricos, textos y límites presentes");

// --- vista de bandeja, formato y Excel (Tarea 2.2) ---
check(
  formatoMoneda(null) === "—" &&
    formatoMoneda(undefined) === "—" &&
    formatoMoneda(Number.NaN) === "—" &&
    formatoMoneda(0) === "$ 0,00" &&
    formatoMoneda(125400.5) === "$ 125.400,50" &&
    formatoMoneda(1200000) === "$ 1.200.000,00" &&
    formatoMoneda(-1500.25) === "-$ 1.500,25",
  "formatoMoneda formatea con puntos, coma decimal, negativos y vacío",
);

check(
  formatoFechaHoraAR("2026-12-02T01:30:00Z") === "01/12/2026 22:30" &&
    formatoFechaHoraAR("2026-06-15T14:05:00Z") === "15/06/2026 11:05",
  "formatoFechaHoraAR convierte UTC a UTC-3 Argentina cruzando medianoche",
);

check(
  armarResumenItems([]) === TEXTOS_PEDIDOS.sinItems &&
    armarResumenItems([{ descripcion: "Insulina Ejemplo", cantidad: 2 }]) === "Insulina Ejemplo × 2" &&
    armarResumenItems([
      { descripcion: "Droga Uno", cantidad: 1.5 },
      { descripcion: "Droga Dos", cantidad: 2 },
      { descripcion: "Droga Tres", cantidad: 3 },
    ]) === "Droga Uno × 1,5 (+2 más)",
  "armarResumenItems resume 0, 1 o varios ítems",
);

const PEDIDOS_MUESTRA: FilaPedidoBandeja[] = [
  {
    id: 101,
    numero: 1001,
    afiliadoId: 10,
    afiliadoNombre: "Pérez Ficticio, Lucía",
    afiliadoDni: "30111222",
    esConfidencial: false,
    obraSocial: "Obra Inventada",
    circuito: "estandar",
    estado: "en_cotizacion",
    fechaRecepcion: "2026-12-01",
    fechaAutorizacion: null,
    fechaDispensa: null,
    precioGuia: 200000,
    drogueriaAdjudicada: null,
    montoAdjudicado: null,
    cantidadCotizaciones: 2,
    surEstado: "pendiente",
    itemsSur: [{ aplicaSur: true, montoSur: 50000 }],
    totalSur: 50000,
    resumenItems: "Factor Ficticio × 1",
    itemsTexto: "Factor Ficticio",
    lugarEntrega: "Farmacia central",
    observaciones: "Llamar antes de enviar",
    importado: false,
  },
  {
    id: 102,
    numero: 1002,
    afiliadoId: 11,
    afiliadoNombre: "CODIG",
    afiliadoDni: null,
    esConfidencial: true,
    obraSocial: "Obra Inventada",
    circuito: "richardet",
    estado: "dispensado",
    fechaRecepcion: "2026-11-10",
    fechaAutorizacion: "2026-11-12",
    fechaDispensa: "2026-11-15",
    precioGuia: 300000,
    drogueriaAdjudicada: "Droguería Test",
    montoAdjudicado: 240000,
    cantidadCotizaciones: 3,
    surEstado: "cobrado",
    itemsSur: [{ aplicaSur: true, montoSur: 120000 }],
    totalSur: 120000,
    resumenItems: "Antirretroviral Ejemplo × 2 (+1 más)",
    itemsTexto: "Antirretroviral Ejemplo Refuerzo Ficticio",
    lugarEntrega: "Sede Norte",
    observaciones: null,
    importado: false,
  },
  {
    id: 103,
    numero: 1003,
    afiliadoId: 12,
    afiliadoNombre: "Gómez Ejemplo, Bruno",
    afiliadoDni: "28999000",
    esConfidencial: false,
    obraSocial: null,
    circuito: "osyc_ec",
    estado: "anulado",
    fechaRecepcion: "2026-12-02",
    fechaAutorizacion: null,
    fechaDispensa: null,
    precioGuia: null,
    drogueriaAdjudicada: null,
    montoAdjudicado: null,
    cantidadCotizaciones: 0,
    surEstado: "no_aplica",
    itemsSur: [],
    totalSur: 0,
    resumenItems: "Analgésico Inventado × 1",
    itemsTexto: "Analgésico Inventado",
    lugarEntrega: null,
    observaciones: null,
    importado: false,
  },
];

check(
  filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "#1001" }).length === 1 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "1001" })[0].id === 101,
  "filtrarPedidos busca por #numero y numero",
);
check(
  filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "perez lucia" }).length === 0 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "perez ficticio" })[0].id === 101 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "30.111.222" })[0].id === 101,
  "filtrarPedidos busca sin tildes y por DNI con puntos",
);
check(
  filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "99887766" }).length === 0 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "codig" })[0].id === 102,
  "privacidad confidencial: no tiene DNI filtrable y se encuentra solo por código",
);
check(
  filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "antirretroviral" })[0].id === 102 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, texto: "drogueria test" })[0].id === 102,
  "filtrarPedidos busca por medicación del ítem y droguería adjudicada",
);
check(
  filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, estado: "en_curso" }).map((p) => p.id).join(",") === "101" &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, estado: "anulado" })[0].id === 103 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, circuito: "richardet" })[0].id === 102 &&
    filtrarPedidos(PEDIDOS_MUESTRA, { ...FILTROS_PEDIDOS_VACIOS, surEstado: "cobrado" })[0].id === 102,
  "filtrarPedidos filtra por en_curso, estado puntual, circuito y estado SUR",
);

const conteoPed = contarPedidosPorEstado(PEDIDOS_MUESTRA);
check(
  conteoPed.todos === 3 &&
    conteoPed.en_curso === 1 &&
    conteoPed.en_cotizacion === 1 &&
    conteoPed.dispensado === 1 &&
    conteoPed.anulado === 1 &&
    conteoPed.recibida === 0,
  "contarPedidosPorEstado totaliza todos, en_curso y los 7 estados",
);

const excelPed = filasPedidosParaExcel(PEDIDOS_MUESTRA);
check(
  excelPed.length === 3 &&
    excelPed[1].Afiliado === "CODIG" &&
    excelPed[1].DNI === TEXTOS.dniOculto &&
    excelPed[1].Estado === "Dispensado" &&
    excelPed[1]["Días hasta compra"] === 2 &&
    excelPed[1]["Días hasta dispensa"] === 5 &&
    excelPed[1]["Monto SUR"] === 120000 &&
    excelPed[0]["Días hasta compra"] === "",
  "filasPedidosParaExcel protege confidenciales (código y —) y calcula días y SUR",
);

// --- Acuerdo con el médico ---
const HOY_AC = "2026-12-29";
const acuerdo = { monto: "45000,50", detalle: "  Se acordó la marca económica con la Dra. Inventada ", autorizadoPorTexto: "", fechaAutorizacion: "" };

const vAc = validarAcuerdoMedico(acuerdo, HOY_AC);
check(
  vAc.ok &&
    JSON.stringify(vAc.datos) ===
      JSON.stringify({
        monto: 45000.5,
        detalle: "Se acordó la marca económica con la Dra. Inventada",
        autorizado_por_texto: null,
        fecha_autorizacion: HOY_AC,
      }),
  "validarAcuerdoMedico arma solo las claves que acepta la RPC y completa la fecha de hoy",
);
const errorAc = (extra: Record<string, unknown>) => {
  const v = validarAcuerdoMedico({ ...acuerdo, ...extra }, HOY_AC);
  return v.ok ? null : v.error;
};
check(
  ["", "0", "-5", "abc", 10_000_000_000, undefined].every((monto) => errorAc({ monto }) === ERRORES_COBERTURAS.precio_invalido),
  "validarAcuerdoMedico exige un importe mayor a 0 y dentro del tope",
);
check(
  ["", "   ", "ab", undefined].every((detalle) => errorAc({ detalle }) === ERRORES_PEDIDOS.motivo_requerido) &&
    errorAc({ detalle: "x".repeat(501) }) === ERRORES_PEDIDOS.motivo_invalido &&
    errorAc({ detalle: "x".repeat(500) }) === null &&
    errorAc({ detalle: "abc" }) === null,
  "validarAcuerdoMedico exige el detalle de 3 a 500 caracteres",
);
check(
  errorAc({ fechaAutorizacion: "2026-12-30" }) === ERRORES_COBERTURAS.fecha_futura &&
    errorAc({ autorizadoPorTexto: "x".repeat(121) }) === ERRORES_PEDIDOS.autorizado_por_invalido &&
    errorAc({ montosSur: [{ itemId: 1, montoSur: "-1" }] }) === ERRORES_PEDIDOS.monto_sur_invalido,
  "validarAcuerdoMedico rechaza fecha futura, autorizante largo y monto SUR inválido",
);
const vAcSur = validarAcuerdoMedico({ ...acuerdo, montosSur: [{ itemId: 7, montoSur: "1500" }] }, HOY_AC);
check(
  vAcSur.ok && JSON.stringify(vAcSur.datos.montos_sur) === JSON.stringify([{ item_id: 7, monto_sur: 1500 }]),
  "validarAcuerdoMedico manda los montos SUR cargados",
);
check(validarAcuerdoMedico(null, HOY_AC).ok === false, "validarAcuerdoMedico rechaza datos vacíos");

const oferta = (importe: number | null) => ({ importe });
check(
  ahorroDelAcuerdo(80, oferta(100)) === 20 &&
    ahorroDelAcuerdo(120, oferta(100)) === -20 &&
    ahorroDelAcuerdo(100, oferta(100)) === 0 &&
    ahorroDelAcuerdo(0.1, oferta(0.3)) === 0.2,
  "ahorroDelAcuerdo da la diferencia contra la mejor cotización, positiva si el médico es más barato",
);
check(
  ahorroDelAcuerdo(80, null) === null && ahorroDelAcuerdo(80, oferta(null)) === null && ahorroDelAcuerdo(null, oferta(100)) === null,
  "ahorroDelAcuerdo devuelve null sin oferta o sin importe acordado",
);
check(
  mensajeDeErrorPedido("acuerdo_sin_cotizaciones") === ERRORES_PEDIDOS.acuerdo_sin_cotizaciones &&
    Boolean(ERRORES_PEDIDOS.acuerdo_sin_cotizaciones),
  "hay texto para acuerdo_sin_cotizaciones",
);
check(
  /detalle del acuerdo/i.test(mensajeParaAcuerdo(ERRORES_PEDIDOS.motivo_requerido)) &&
    /detalle del acuerdo/i.test(mensajeParaAcuerdo(ERRORES_PEDIDOS.motivo_invalido)) &&
    mensajeParaAcuerdo(ERRORES_PEDIDOS.precio_invalido ?? "otro") === (ERRORES_PEDIDOS.precio_invalido ?? "otro"),
  "en el acuerdo los errores nombran el detalle, no un motivo, y el resto queda igual",
);

const rep = [{ itemId: 1, cotizacionId: 10 }, { itemId: "2", cotizacionId: "11", importe: 999 }];
const vRep = validarReparto({ reparto: rep, motivoEleccion: "  Por plazo  ", autorizadoPorTexto: " Ana Inventada ", fechaAutorizacion: "", montosSur: [] }, HOY_AC);
check(
  vRep.ok && JSON.stringify(vRep.datos) === JSON.stringify({
    reparto: [{ item_id: 1, cotizacion_id: 10 }, { item_id: 2, cotizacion_id: 11 }],
    motivo_eleccion: "Por plazo",
    autorizado_por_texto: "Ana Inventada",
    fecha_autorizacion: HOY_AC,
    montos_sur: [],
  }),
  "validarReparto manda solo las claves de la RPC y nunca un importe",
);
const vRepSinSur = validarReparto({ reparto: rep }, HOY_AC);
check(vRepSinSur.ok && !("montos_sur" in vRepSinSur.datos) && vRepSinSur.datos.motivo_eleccion === null, "validarReparto sin montos SUR omite la clave");
const errorReparto = (d: Parameters<typeof validarReparto>[0]) => {
  const v = validarReparto(d, HOY_AC);
  return v.ok ? "" : v.error;
};
for (const [que, reparto] of [
  ["faltante", undefined],
  ["vacío", []],
  ["de 51", Array.from({ length: 51 }, (_, i) => ({ itemId: i + 1, cotizacionId: 1 }))],
  ["con un ítem repetido", [rep[0], rep[0]]],
  ["con un ítem inválido", [{ itemId: 0, cotizacionId: 1 }]],
  ["con un elemento nulo", [null]],
] as const) {
  check(errorReparto({ reparto }) === ERRORES_PEDIDOS.desglose_invalido, `validarReparto rechaza un reparto ${que}`);
}
check(errorReparto({ reparto: [{ itemId: 1 }] }) === ERRORES_PEDIDOS.cotizacion_no_encontrada, "validarReparto exige la cotización de cada ítem");
check(errorReparto({ reparto: rep, motivoEleccion: "x".repeat(501) }) === ERRORES_PEDIDOS.motivo_invalido, "validarReparto limita el motivo");
check(errorReparto({ reparto: rep, autorizadoPorTexto: "x".repeat(121) }) === ERRORES_PEDIDOS.autorizado_por_invalido, "validarReparto limita autorizado por");
check(validarReparto({ reparto: rep, fechaAutorizacion: "2099-01-01" }, HOY_AC).ok === false, "validarReparto rechaza una fecha futura");
check(errorReparto({ reparto: rep, montosSur: [{ itemId: 1, montoSur: "-1" }] }) === ERRORES_PEDIDOS.monto_sur_invalido, "validarReparto valida los montos SUR");
check(validarReparto(null, HOY_AC).ok === false, "validarReparto rechaza datos vacíos");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
