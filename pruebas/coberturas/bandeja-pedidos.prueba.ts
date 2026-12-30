// Pruebas de la bandeja de pedidos paginada (src/lib/coberturas/bandeja-pedidos.ts):
// validación estricta de lo que manda el navegador y lectura de lo que devuelve
// la base. Sin base ni red. Todos los datos son inventados.
import {
  argumentosRpcBandeja,
  desdeDePagina,
  FILTROS_INICIALES_BANDEJA,
  MAXIMO_FILAS_EXCEL,
  parsearRespuestaBandeja,
  sinPedidosRepetidos,
  TAMANO_LOTE_EXCEL,
  TAMANO_PAGINA_BANDEJA,
  totalPaginas,
  validarConsultaBandeja,
  validarFiltrosBandeja,
} from "./bandeja-pedidos";
import { armarResumenItems, armarResumenItemsCorto, filasPedidosParaExcel, FILTROS_PEDIDOS_VACIOS } from "./pedidos-vista";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- la bandeja abre en "En curso" y pagina de a 50 ---
check(FILTROS_INICIALES_BANDEJA.estado === "en_curso" && FILTROS_INICIALES_BANDEJA.texto === "", "la bandeja abre en 'En curso' y sin texto");
check(FILTROS_PEDIDOS_VACIOS.estado === "", "los filtros vacíos siguen siendo 'Todos'");
check(TAMANO_PAGINA_BANDEJA === 50 && TAMANO_LOTE_EXCEL <= 500 && MAXIMO_FILAS_EXCEL >= 1285, "página de 50; lote de Excel dentro del tope de la RPC");
check(desdeDePagina(1) === 0 && desdeDePagina(2) === 50 && desdeDePagina(7) === 300, "desde de cada página");
check(totalPaginas(0) === 1 && totalPaginas(1) === 1 && totalPaginas(50) === 1 && totalPaginas(51) === 2 && totalPaginas(1285) === 26, "total de páginas (mínimo 1)");

// --- validación de filtros ---
const bien = { texto: "  Pérez  ", estado: "en_curso", circuito: "richardet", surEstado: "pendiente" };
const f = validarFiltrosBandeja(bien);
check(f !== null && f.texto === "Pérez" && f.estado === "en_curso" && f.circuito === "richardet" && f.surEstado === "pendiente", "filtros válidos: recorta el texto");
check(validarFiltrosBandeja({ texto: "", estado: "", circuito: "", surEstado: "" }) !== null, "filtros vacíos válidos");
check(validarFiltrosBandeja({ ...bien, estado: "dispensado" })?.estado === "dispensado", "cualquier estado de pedido es válido");
check(validarFiltrosBandeja({ ...bien, texto: "x".repeat(100) }) !== null, "100 caracteres de búsqueda alcanzan");
check(validarFiltrosBandeja({ ...bien, texto: "x".repeat(101) }) === null, "101 caracteres de búsqueda no");
check(validarFiltrosBandeja({ ...bien, texto: " ".repeat(300) + "ab" }) !== null, "los espacios de los costados no cuentan para el largo");
for (const [campo, valor] of [
  ["estado", "inventado"],
  ["estado", null],
  ["circuito", "otro"],
  ["surEstado", "x"],
  ["texto", 5],
  ["texto", null],
  ["circuito", 1],
] as const) {
  check(validarFiltrosBandeja({ ...bien, [campo]: valor }) === null, `filtro inválido: ${campo} = ${String(valor)}`);
}
check(validarFiltrosBandeja({ ...bien, extra: 1 }) === null, "una clave de más se rechaza (estricto)");
check(validarFiltrosBandeja({ texto: "", estado: "", circuito: "" }) === null, "falta una clave");
check(validarFiltrosBandeja(null) === null && validarFiltrosBandeja("x") === null && validarFiltrosBandeja([]) === null && validarFiltrosBandeja(undefined) === null, "no objetos");

// --- validación de la consulta (filtros + página) ---
check(validarConsultaBandeja({ filtros: bien, pagina: 3 })?.pagina === 3, "consulta válida");
for (const pagina of [0, -1, 1.5, NaN, Infinity, 20001, "2", null]) {
  check(validarConsultaBandeja({ filtros: bien, pagina }) === null, `página inválida: ${String(pagina)}`);
}
check(validarConsultaBandeja({ filtros: bien, pagina: 1, otra: true }) === null, "consulta con clave de más");
check(validarConsultaBandeja({ filtros: { ...bien, estado: "x" }, pagina: 1 }) === null, "consulta con filtros inválidos");
check(validarConsultaBandeja({ pagina: 1 }) === null, "consulta sin filtros");

// --- argumentos de la RPC ---
const args = argumentosRpcBandeja(f!, 50, 100, true);
check(
  args.p_texto === "Pérez" && args.p_estado === "en_curso" && args.p_circuito === "richardet" && args.p_sur === "pendiente" &&
    args.p_limite === 50 && args.p_desde === 100 && args.p_con_resumen === true && Object.keys(args).length === 7,
  "argumentos de la RPC con los nombres de la base",
);

// --- resumen de ítems (misma regla que la bandeja anterior) ---
check(armarResumenItemsCorto(null, 0) === "Sin ítems" && armarResumenItemsCorto(null, 3) === "Sin ítems", "sin primer ítem: 'Sin ítems'");
check(armarResumenItemsCorto({ descripcion: "Insulina", cantidad: 2 }, 1) === "Insulina × 2", "un ítem");
check(armarResumenItemsCorto({ descripcion: "Insulina", cantidad: 1.5 }, 3) === "Insulina × 1,5 (+2 más)", "varios ítems: el primero y cuántos más");
check(
  armarResumenItems([{ descripcion: "A", cantidad: 1 }, { descripcion: "B", cantidad: 2 }]) === armarResumenItemsCorto({ descripcion: "A", cantidad: 1 }, 2) &&
    armarResumenItems([]) === "Sin ítems",
  "armarResumenItems da lo mismo que la versión corta",
);

// --- lectura de la respuesta de la base ---
const fila = (extra: Record<string, unknown> = {}) => ({
  id: 7, numero: 1007, afiliado_id: 3, afiliado_nombre: "Pérez Inventado, Juan", afiliado_dni: "30111222", es_confidencial: false,
  obra_social: "OSFOT Inventada", circuito: "estandar", estado: "recibida", fecha_recepcion: "2026-12-01", fecha_autorizacion: null,
  fecha_dispensa: null, precio_guia: "1000.50", drogueria_adjudicada: null, monto_adjudicado: null, cantidad_cotizaciones: 2,
  sur_estado: "pendiente", total_sur: 500, cantidad_items: 2, primer_item: { descripcion: "Insulina", cantidad: "2.00" },
  lugar_entrega: null, observaciones: "Nota inventada", importado: false, ...extra,
});
const resumenCrudo = {
  conteo: { todos: 5, en_curso: 3, recibida: 1, en_cotizacion: 1, en_autorizacion: 0, adjudicado: 1, disponible: 0, dispensado: 1, anulado: 1 },
  kpis: { activos: 4, dispensados: 1, promedioDiasCompra: 2.5, promedioDiasDispensa: null, ahorroTotalVsGuia: 1200 },
  sur: { pendiente: { cantidad: 1, monto: 500 }, presentado: { cantidad: 0, monto: 0 }, cobrado: { cantidad: 1, monto: 700 }, totalRecuperable: 1200 },
};
const completa = parsearRespuestaBandeja({ total: 5, filas: [fila()], ...resumenCrudo });
check(completa !== null && completa.total === 5 && completa.filas.length === 1 && completa.resumen !== null, "respuesta completa");
const p = completa?.filas[0];
check(
  p?.afiliadoNombre === "Pérez Inventado, Juan" && p.afiliadoDni === "30111222" && p.precioGuia === 1000.5 && p.resumenItems === "Insulina × 2 (+1 más)" &&
    p.cantidadCotizaciones === 2 && p.totalSur === 500 && p.surEstado === "pendiente" && p.importado === false && p.observaciones === "Nota inventada",
  "una fila se convierte a la forma de la bandeja",
);
check(completa?.resumen?.conteo.en_curso === 3 && completa.resumen.conteo.anulado === 1 && completa.resumen.kpis.promedioDiasDispensa === null && completa.resumen.sur.cobrado.monto === 700, "contadores, indicadores y SUR");
const sinResumen = parsearRespuestaBandeja({ total: 1, filas: [fila()], conteo: null, kpis: null, sur: null });
check(sinResumen !== null && sinResumen.resumen === null && sinResumen.filas.length === 1, "respuesta sin resumen (Excel)");
check(parsearRespuestaBandeja({ total: 0, filas: [], ...resumenCrudo })?.filas.length === 0, "respuesta vacía");

// confidenciales: solo código y sin DNI, aunque la base mandara el DNI por error
const conf = parsearRespuestaBandeja({ total: 1, filas: [fila({ es_confidencial: true, afiliado_nombre: "QWXZY", afiliado_dni: "48100003" })], ...resumenCrudo })?.filas[0];
check(conf?.afiliadoNombre === "QWXZY" && conf.afiliadoDni === null && conf.esConfidencial === true, "un confidencial sale con su código y sin DNI");
const confSinCodigo = parsearRespuestaBandeja({ total: 1, filas: [fila({ es_confidencial: true, afiliado_nombre: null, afiliado_dni: null })], ...resumenCrudo })?.filas[0];
check(confSinCodigo?.afiliadoNombre === "Confidencial", "un confidencial sin código se muestra como 'Confidencial'");
check(parsearRespuestaBandeja({ total: 1, filas: [fila({ afiliado_nombre: null })], ...resumenCrudo })?.filas[0].afiliadoNombre === "—", "un afiliado sin nombre muestra —");
check(parsearRespuestaBandeja({ total: 1, filas: [fila({ cantidad_items: 0, primer_item: null })], ...resumenCrudo })?.filas[0].resumenItems === "Sin ítems", "un pedido sin ítems");

// formas rotas: la pantalla muestra el error, no datos a medias
for (const [nombre, crudo] of [
  ["null", null],
  ["sin filas", { total: 1, ...resumenCrudo }],
  ["sin total", { filas: [], ...resumenCrudo }],
  ["total no numérico", { total: "x", filas: [], ...resumenCrudo }],
  ["estado desconocido", { total: 1, filas: [fila({ estado: "inventado" })], ...resumenCrudo }],
  ["circuito desconocido", { total: 1, filas: [fila({ circuito: "x" })], ...resumenCrudo }],
  ["SUR desconocido", { total: 1, filas: [fila({ sur_estado: "x" })], ...resumenCrudo }],
  ["fila sin id", { total: 1, filas: [fila({ id: null })], ...resumenCrudo }],
  ["fila que no es objeto", { total: 1, filas: [5], ...resumenCrudo }],
  ["conteo incompleto", { total: 1, filas: [], ...resumenCrudo, conteo: { todos: 1, en_curso: 1 } }],
  ["kpis rotos", { total: 1, filas: [], ...resumenCrudo, kpis: { activos: "x" } }],
  ["SUR roto", { total: 1, filas: [], ...resumenCrudo, sur: { pendiente: 1 } }],
] as const) {
  check(parsearRespuestaBandeja(crudo) === null, `respuesta rota: ${nombre}`);
}

// el Excel sale de las mismas filas (confidenciales con código y —)
const excel = filasPedidosParaExcel(parsearRespuestaBandeja({ total: 2, filas: [fila(), fila({ id: 8, numero: 1008, es_confidencial: true, afiliado_nombre: "QWXZY", afiliado_dni: null })], ...resumenCrudo })!.filas);
check(excel.length === 2 && excel[0]["N°"] === 1007 && excel[0].DNI === "30111222" && excel[1].Afiliado === "QWXZY" && excel[1].DNI === "—" && excel[0].Medicación === "Insulina × 2 (+1 más)" && excel[0]["Monto SUR"] === 500,
  "las filas de la bandeja alcanzan para armar el Excel con las mismas columnas");

// un pedido que se repite entre dos lotes del Excel sale una sola vez, en su primer lugar
check(JSON.stringify(sinPedidosRepetidos([{ id: 3, v: "a" }, { id: 2, v: "b" }, { id: 3, v: "c" }, { id: 1, v: "d" }])) === JSON.stringify([{ id: 3, v: "a" }, { id: 2, v: "b" }, { id: 1, v: "d" }]), "sin pedidos repetidos: conserva el primero y el orden");
check(sinPedidosRepetidos([]).length === 0, "sin pedidos repetidos: lista vacía");
check(validarFiltrosBandeja({ ...FILTROS_INICIALES_BANDEJA, texto: "a\u0000b" }) === null, "un carácter nulo en la búsqueda se rechaza");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
