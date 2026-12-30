// Pruebas unitarias del importador de pedidos históricos (Etapa 2, Tarea 2.3).
// Sin base ni red. Todos los datos son inventados; simulan rarezas del Excel real.
import { armarImportacionPedidos } from "./importar-pedidos/armar";
import { normalizarDrogueria } from "./importar-pedidos/droguerias";
import { tipoDeHojaPedidos, ubicarColumnasPedidos } from "./importar-pedidos/hojas";
import {
  hashClaveImportacion,
  parsearCantidad,
  parsearCantidadAutorizada,
  parsearCuilDni,
  parsearFechaExcel,
  parsearMontoExcel,
} from "./importar-pedidos/parsear";
import {
  ERRORES_IMPORTAR_PEDIDOS,
  NOMBRE_PROBLEMA_PEDIDO,
  textoDeCodigoImportarPedido,
  TEXTOS_IMPORTAR_PEDIDOS,
} from "./importar-pedidos/textos";
import { GRAVEDAD_PEDIDO, TIPOS_PROBLEMA_PEDIDOS } from "./importar-pedidos/tipos";
import { validarLotePedidos } from "./importar-pedidos/validar-lote";
import type { HojaLeida } from "./importar/tipos";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { ERRORES_COBERTURAS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

const HOY = "2026-12-02";

// --- 1. Textos y tipos ---
check(
  TIPOS_PROBLEMA_PEDIDOS.every((p) => NOMBRE_PROBLEMA_PEDIDO[p] && GRAVEDAD_PEDIDO[p]),
  "hay etiqueta y gravedad para cada problema del importador de pedidos",
);
check(
  Object.keys(ERRORES_IMPORTAR_PEDIDOS).length >= 5 && TEXTOS_IMPORTAR_PEDIDOS.titulo.length > 0,
  "textos y códigos de error presentes",
);
check(
  textoDeCodigoImportarPedido("no_autorizado").length > 0 && textoDeCodigoImportarPedido("desconocido").length > 0,
  "textoDeCodigoImportarPedido traduce conocidos y desconocidos",
);
const clavesImp = Object.keys(ERRORES_IMPORTAR_PEDIDOS);
const clavesOtros = [...Object.keys(ERRORES_PEDIDOS), ...Object.keys(ERRORES_COBERTURAS)];
check(
  clavesImp.every(
    (a) =>
      clavesImp.every((b) => a === b || !b.includes(a)) &&
      clavesOtros.every((b) => a === b || (!b.includes(a) && !a.includes(b))),
  ),
  "ERRORES_IMPORTAR_PEDIDOS no tiene colisiones por subcadena con ERRORES_PEDIDOS ni ERRORES_COBERTURAS",
);

// --- 2. Parseo de fechas (raw: true y strings) ---
check(parsearFechaExcel(46358, HOY).fecha === "2026-12-02", "serial Excel 46358 -> 2026-12-02");
check(parsearFechaExcel(46358.75, HOY).fecha === "2026-12-02", "serial Excel decimal ignora hora");
check(parsearFechaExcel(6620477, HOY).problema === "fecha_ilegible", "serial corrupto 6620477 rechazado");
check(parsearFechaExcel(8446859, HOY).problema === "fecha_ilegible", "serial corrupto 8446859 rechazado");
check(parsearFechaExcel("15/11/2026", HOY).fecha === "2026-11-15", "fecha DD/MM/AAAA");
check(parsearFechaExcel("5/3/26", HOY).fecha === "2026-03-05", "fecha D/M/AA");
check(parsearFechaExcel("2026-07-16 00:00:00", HOY).fecha === "2026-07-16", "fecha ISO con hora");
check(parsearFechaExcel("ENTREGADO 17/11", HOY, 2025).fecha === "2025-11-17", "fecha embebida sin año usa año referencia");
check(parsearFechaExcel("10/01/2028", HOY).problema === "fecha_futura", "fecha futura rechazada");
check(parsearFechaExcel("SE RETIRA MAÑANA", HOY).fecha === null && parsearFechaExcel("SE RETIRA MAÑANA", HOY).problema === null,
  "texto libre sin números no falla como fecha");

// --- 3. Parseo de montos ---
check(parsearMontoExcel(125400.5).estado === "ok" && parsearMontoExcel(125400.5).valor === 125400.5, "monto numérico");
check(parsearMontoExcel("$ 1.234.567,89").valor === 1234567.89, "monto string AR");
check(parsearMontoExcel("$125,400.50").valor === 125400.5, "monto string US");
check(parsearMontoExcel("99.999,9").valor === 99999.9, "monto string con 1 decimal");
check(parsearMontoExcel("---").estado === "vacio", "guiones se consideran vacíos");
check(parsearMontoExcel("NO COTIZA").estado === "no_cotiza" && parsearMontoExcel("S/C").estado === "no_cotiza", "NO COTIZA / S/C");
check(parsearMontoExcel("SEGUN PPTO").estado === "invalido", "texto sin importe marcado inválido");

// --- 4. Parseo de cantidades y CUIL/DNI ---
check(parsearCantidad("2 CAJAS").valor === 2, "cantidad extrae número inicial");
check(parsearCantidad(3).valor === 3, "cantidad numérica directa");
check(parsearCantidad("UN ENVASE").valor === null && parsearCantidad("UN ENVASE").aclaracion === "UN ENVASE", "cantidad texto conserva aclaración");
check(parsearCantidadAutorizada(1).valor === 1, "cantidad autorizada numérica");
check(parsearCantidadAutorizada("100% WP").valor === null && parsearCantidadAutorizada("100% WP").aclaracion === "100% WP",
  "porcentaje en autorizada no se toma como cantidad");

const cuilOk = parsearCuilDni(20301112220);
check(cuilOk !== null && cuilOk.dni === "30111222" && cuilOk.cuil === "20301112220", "CUIL numérico 11 dígitos extrae DNI");
check(parsearCuilDni("27-28999000-4")?.dni === "28999000", "CUIL con guiones extrae DNI");
check(parsearCuilDni("30111222")?.dni === "30111222", "DNI directo de 8 dígitos");
check(parsearCuilDni(46100) === null && parsearCuilDni("") === null, "serial de fecha o vacío en CUIT rechazado");

// --- 5. Normalización de droguerías ---
const d1 = normalizarDrogueria("GLM GROUP - PAMPA");
check(d1.tipo === "ok" && d1.nombre === "GLM Group - Pampa" && d1.estado === "completa", "alias GLM Group - Pampa");
const d2 = normalizarDrogueria("ROSFAR (PARCIAL)");
check(d2.tipo === "ok" && d2.nombre === "Rosfar" && d2.estado === "parcial", "droguería parcial detectada");
const d3 = normalizarDrogueria("LIDER");
const d4 = normalizarDrogueria("DROG LIDER");
check(d3.tipo === "ok" && d4.tipo === "ok" && d3.nombre === d4.nombre, "alias Droguería Líder unificados");
const d5 = normalizarDrogueria("MEDITERRANEA");
const d6 = normalizarDrogueria("MEDITERRÁNEA");
check(d5.tipo === "ok" && d6.tipo === "ok" && d5.nombre === d6.nombre, "tildes unificadas en Mediterránea");
check(normalizarDrogueria("NO COTIZA").tipo === "no_cotiza", "NO COTIZA en celda droguería");
const dLarga = normalizarDrogueria("DROGUERIA EJEMPLO INVENTADA CON UNA ACLARACION MUY LARGA DE PRECIO Y CONDICIONES ESPECIALES QUE SUPERA OCHENTA CARACTERES");
check(dLarga.tipo === "ok" && dLarga.nombre.length <= 80 && dLarga.nota !== null, "nombre droguería largo recortado <= 80");
const dAlt = normalizarDrogueria("ROSFAR (ALT)");
const dRep = normalizarDrogueria("C&C MEDICAL (2)");
const dNota = normalizarDrogueria("REINTEGRO AFILIADO");
check(
  dAlt.tipo === "ok" && dAlt.nombre === "Rosfar" && dAlt.tipoOferta === "alternativo" &&
    dRep.tipo === "ok" && dRep.nombre === "C&C Medical" &&
    dNota.tipo === "nota",
  "detecta alternativo, consolida sufijos numéricos y separa notas no droguería",
);

// --- 6. Clave determinista sin PII ---
const claveA = hashClaveImportacion("ok_cierre", "30111222", "2026-11-01", "Droga Ficticia", 1);
const claveB = hashClaveImportacion("ok_cierre", "30111222", "2026-11-01", "Droga Ficticia", 2);
check(
  claveA.startsWith("imp:") &&
    claveA.length <= 80 &&
    !claveA.includes("30111222") &&
    claveA !== claveB &&
    claveA === hashClaveImportacion("ok_cierre", "30111222", "2026-11-01", "Droga Ficticia", 1),
  "hashClaveImportacion determinista, distinto por ocurrencia y sin DNI",
);

// --- 7. Reconocimiento de las 6 hojas y columnas variantes ---
check(
  tipoDeHojaPedidos("EN PROCESO PEDIDOS") === "en_proceso" &&
    tipoDeHojaPedidos("AUTORIZ DISPENSA") === "autoriz_dispensa" &&
    tipoDeHojaPedidos("OK DISPENSA - CIERRE") === "ok_cierre" &&
    tipoDeHojaPedidos("RICHARDET") === "richardet" &&
    tipoDeHojaPedidos("OSYC - EC") === "osyc_ec" &&
    tipoDeHojaPedidos("BIENESTAR SALUD ") === "bienestar" &&
    tipoDeHojaPedidos("OTRA HOJA") === null,
  "mapeo exacto de las 6 hojas incluido espacio final",
);

const colOsyc = ubicarColumnasPedidos([
  ["AFILIADOF", "CUIT / CUIL", "OBRA SOCIAL", "MEDICAMENTO/INSUMO", "Operador", "Cantidad Autorizada Auditoria Medica", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO", "facturado a OSYC bajo modalidad EC"],
]);
check(colOsyc !== null && colOsyc.afiliado === 0 && colOsyc.operador === 4 && colOsyc.facturadoOsyc === 9 && colOsyc.presupuestos.length === 1,
  "ubicarColumnasPedidos maneja AFILIADOF, Operador y facturado a OSYC");

const colRich = ubicarColumnasPedidos([
  ["AFILIADO", "CUIT / CUIL", "MEDICAMENTO/INSUMO", "AUTORIZADO AUDITORIA", "Operador", "FECHA MAIL PEDIDO", "FECHA MAIL PEDIDO", "VALOR REFERENCIAL 1", "MONTO", "AUTORIZA PRESUPUESTO", "MONTO TOTAL"],
]);
check(colRich !== null && colRich.fechaMail === 5 && colRich.fechaPresupuestos === 6 && colRich.presupuestos[0]?.monto === 8 && colRich.montoTotal === 10,
  "ubicarColumnasPedidos maneja columnas propias de RICHARDET");

// --- 8. Armado completo de las 6 hojas (datos 100% inventados) ---
const hojasPrueba: HojaLeida[] = [
  {
    nombre: "EN PROCESO PEDIDOS",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "CUIl/CUiT TITULAR", "OBRA SOCIAL", "SSS EN OS A LA COMPRA", "LOCALIDAD", "PROVINCIA", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "CANTIDAD", "LABORATORIO", "Cantidad Autorizada Aud Medica", "Fecha Recep pedido", "FECHA MAIL PEDIDO", "FECHA ENVIO PRESUP", "PRESUPUESTO 1", "MONTO", "PRESUPUESTO 2", "MONTO", "PRECIO GUIA BS.AS.", "FECHA DE COMPRA", "OBSERVACIONES"],
      ["PEREZ INVENTADA, ANA", 27301112224, 27301112224, "OSFOT ACCESMED", "SI - TIT", "Córdoba", "Córdoba", "Diabetes", "Insulina Ficticia 100U", "2 CAJAS", "Lab Test", 2, 46340, 46341, 46342, "C&C MEDICAL", 120000, "GLM GROUP - PAMPA", "$ 135.000,00", 160000, "", "Pedido urgente"],
    ],
  },
  {
    nombre: "AUTORIZ DISPENSA",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "CANTIDAD", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO", "FECHA DE COMPRA", "DISPENSA INFORMADA POR PROVEEDOR", "ESTADO ACTUAL", "MEDICACION RETIRADA"],
      ["GOMEZ FICTICIO, JUAN", "20289990001", "OSMITA", "Oncología", "Comprimidos Prueba 50", "1", 46300, "ROSFAR (PARCIAL)", 50000, 46305, "", "DISPONIBLE PARA RETIRAR EN FARMACIA NORTE", ""],
    ],
  },
  {
    nombre: "OK DISPENSA - CIERRE",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICACION", "CANTIDAD", "Cantidad Autorizada Auditoria Medica", "Fecha Recep pedido", "FECHA MAIL PEDIDO", "PRESUPUESTO 1", "MONTO", "PRESUPUESTO 2", "MONTO", "PRECIO GUIA BS.AS.", "FECHA DE COMPRA", "DISPENSA INFORMADA POR PROVEEDOR", "INFORMADO A DPTO COBERTURAS", "OBSERVACIONES"],
      // Caso 1: cerrado sin fecha recepción (toma FECHA MAIL PEDIDO), mismo proveedor duplicado, dispensa texto sin fecha, 1 fila duplicada repetida para idempotencia distinta.
      ["PEREZ INVENTADA, ANA", 27301112224, "OSFOT", "Diabetes", "Tiras Reactivas Test", "CAJA X 50", 1, "", 46200, "LIDER", 80000, "DROG LIDER", 75000, 95000, 46205, "ENTREGADO EL MISMO MES", "SI", "Revisar tiras"],
      ["PEREZ INVENTADA, ANA", 27301112224, "OSFOT", "Diabetes", "Tiras Reactivas Test", "CAJA X 50", 1, "", 46200, "LIDER", 80000, "DROG LIDER", 75000, 95000, 46205, "ENTREGADO EL MISMO MES", "SI", "Revisar tiras"],
      // Caso 2: bloqueada sin CUIT válido (no debe generar pedido)
      ["SIN CUIT FICTICIO, PEDRO", "", "OSFOT", "Otras", "Jarabe Inventado", "1", 1, 46210, "", "ROSFAR", 1000, "", "", "", "", "", "", ""],
      // Caso 3: HIV sin código en la planilla de pedidos -> marca es_confidencial=true y codigo_confidencial=null (SQL vincula si existe o bloquea si es nuevo)
      ["LOPEZ FICTICIO, CARLOS", 20315556668, "OSFOT", "HIV", "Antirretroviral Prueba", "1", 1, 46212, "", "ROSFAR", 2000, "", "", "", "", "", "", ""],
      // Caso 4: medicación vacía con diagnóstico -> se infiere descripción con aviso medicacion_inferida
      ["DIAZ EJEMPLO, LUCAS", 20309998882, "OSFOT", "Oncología", "", "1", 1, 46214, "", "ROSFAR", 5000, "", "", "", "", "", "", "Detalle medicación en obs"],
    ],
  },
  {
    nombre: "RICHARDET",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "Operador", "FECHA MAIL PEDIDO", "FECHA MAIL PEDIDO", "VALOR REFERENCIAL 1", "MONTO", "AUTORIZA PRESUPUESTO", "MONTO TOTAL"],
      ["RUIZ EJEMPLO, LAURA", 27324445550, "OSYC", "Cardiología", "Medicación Cardio Ficticia", "Operador Demo", 46310, 46311, "MEDITERRANEA", 90000, "AUTORIZA PRESUPUESTO RICHARDET", 90000],
    ],
  },
  {
    nombre: "OSYC - EC",
    filas: [
      ["AFILIADOF", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "CANTIDAD", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO", "FECHA DE COMPRA", "facturado a OSYC bajo modalidad EC", "DISPENSA INFORMADA POR PROVEEDOR"],
      ["SILVA FICTICIA, MARTA", 27293334442, "OSYC", "Reumatología", "Inyectable Inventado", "1", 46280, "COFARSUR", 140000, 46285, 46290, "ENTREGADO 20/11"],
    ],
  },
  {
    nombre: "BIENESTAR SALUD ",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "CANTIDAD", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO", "OBSERVACIONES"],
      ["SOSA EJEMPLO, DIEGO", 20337778889, "OSFOT", "Diabetes", "Agujas Ejemplo 4mm", "2", 46345, "DIVARO", 18000, "En evaluación"],
    ],
  },
];

const res = armarImportacionPedidos(hojasPrueba, HOY);
check(res.pedidos.length === 9, `arma 9 pedidos válidos (incluye HIV y fallback med), obtuvo ${res.pedidos.length}`);
check(res.resumen.bloqueantes === 1, `cuenta 1 fila bloqueante (sin CUIT), obtuvo ${res.resumen.bloqueantes}`);
check(
  res.problemas.some((p) => p.hoja === "OK DISPENSA - CIERRE" && p.fila === 4 && p.tipo === "dni_invalido") &&
    res.problemas.some((p) => p.hoja === "OK DISPENSA - CIERRE" && p.fila === 6 && p.tipo === "medicacion_inferida") &&
    res.problemas.some((p) => p.tipo === "drogueria_duplicada"),
  "reporta problemas por hoja, fila y tipo sin PII",
);

const pedEnProceso = res.pedidos[0];
const pedDisp = res.pedidos[1];
const pedCierre1 = res.pedidos[2];
const pedCierre2 = res.pedidos[3];
const pedHiv = res.pedidos[4];
const pedMedInf = res.pedidos[5];
const pedRich = res.pedidos[6];
const pedOsyc = res.pedidos[7];
const pedBien = res.pedidos[8];
check(
  pedHiv.afiliado.es_confidencial === true && pedHiv.afiliado.codigo_confidencial === null &&
    pedMedInf.item.descripcion.startsWith("Sin detalle ("),
  "HIV marca es_confidencial sin bloquear existentes y medicación vacía infiere diagnóstico",
);
check(pedEnProceso.circuito === "estandar" && pedEnProceso.estado === "en_cotizacion" && pedEnProceso.cotizaciones.length === 2,
  "EN PROCESO armado con 2 cotizaciones");
check(pedDisp.estado === "disponible" && pedDisp.cotizaciones[0].estado === "parcial", "AUTORIZ DISPENSA disponible y parcial");
check(
  pedCierre1.estado === "dispensado" &&
    pedCierre1.fecha_dispensa === null &&
    pedCierre1.cotizacion_adjudicada_indice === 0 &&
    pedCierre1.cotizaciones[1].tipo_oferta === "alternativo" &&
    pedCierre1.informado_coberturas === true,
  "OK DISPENSA cerrado, droguería repetida pasa a alternativo e informado_coberturas=true",
);
check(pedCierre1.importacion_clave !== pedCierre2.importacion_clave, "dos filas idénticas reciben importacion_clave distinta");
// PEREZ INVENTADA, ANA tiene 1 pedido abierto (en_cotizacion) y 2 cerrados -> afiliado activo=true
// SILVA FICTICIA, MARTA tiene solo 1 pedido cerrado -> afiliado activo=false
check(pedCierre1.afiliado.activo === true && pedOsyc.afiliado.activo === false, "coherencia afiliado.activo por DNI");
check(pedRich.circuito === "richardet" && pedRich.estado === "adjudicado" && pedRich.monto_adjudicado === 90000, "RICHARDET adjudicado con monto total");
check(pedOsyc.circuito === "osyc_ec" && pedOsyc.estado === "dispensado" && pedOsyc.factura_recibida === true, "OSYC dispensado y facturado");
check(pedBien.circuito === "bienestar" && pedBien.estado === "en_cotizacion", "BIENESTAR SALUD en cotización");

// --- 9. Validación de lote (validarLotePedidos) ---
check(validarLotePedidos([pedEnProceso, pedCierre1]) === true, "validarLotePedidos acepta lote válido");
check(validarLotePedidos([]) === false && validarLotePedidos("no") === false, "validarLotePedidos rechaza vacío y no-array");
check(validarLotePedidos(Array.from({ length: 101 }, () => pedEnProceso)) === false, "validarLotePedidos rechaza >100");
check(validarLotePedidos([{ ...pedEnProceso, extra: 1 }]) === false, "validarLotePedidos rechaza clave desconocida");
check(validarLotePedidos([{ ...pedEnProceso, importacion_clave: "" }]) === false, "validarLotePedidos rechaza clave vacía");
check(validarLotePedidos([{ ...pedEnProceso, observaciones: "x".repeat(2001) }]) === false, "validarLotePedidos rechaza observaciones >2000");
check(validarLotePedidos([{ ...pedEnProceso, estado: "anulado" }]) === false, "validarLotePedidos rechaza estado anulado");
check(
  validarLotePedidos([{ ...pedCierre1, cotizacion_adjudicada_indice: 1.5 }]) === false &&
    validarLotePedidos([{ ...pedCierre1, cotizacion_adjudicada_indice: 9 }]) === false,
  "validarLotePedidos rechaza cotizacion_adjudicada_indice decimal o fuera de rango",
);
check(
  validarLotePedidos([
    {
      ...pedCierre1,
      cotizacion_adjudicada_indice: 0,
      cotizaciones: [{ drogueria: "Rosfar", estado: "no_cotiza", tipo_oferta: "marca", importe: null, observaciones: null }],
    },
  ]) === false &&
    validarLotePedidos([
      {
        ...pedEnProceso,
        cotizaciones: [{ drogueria: "Rosfar", estado: "no_cotiza", tipo_oferta: "marca", importe: 1000, observaciones: null }],
      },
    ]) === false,
  "validarLotePedidos rechaza adjudicar no_cotiza e importe en no_cotiza",
);

// --- 10. Consistencia HIV por DNI, fila sin fecha idempotente y NO AUTORIZA ---
const hojasExtras: HojaLeida[] = [
  {
    nombre: "EN PROCESO PEDIDOS",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO"],
      ["MARTINEZ FICTICIO, SOL", 27341112227, "Control", "Medicación Genérica", "", "ROSFAR", 10000],
      ["MARTINEZ FICTICIO, SOL XCDFF", 27341112227, "HIV", "Antirretroviral Genérico", 46340, "ROSFAR", 20000],
    ],
  },
  {
    nombre: "RICHARDET",
    filas: [
      ["AFILIADO", "CUIT / CUIL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "FECHA MAIL PEDIDO", "VALOR REFERENCIAL 1", "MONTO", "AUTORIZA PRESUPUESTO"],
      ["GARCIA PRUEBA, PABLO", 20351112225, "Oncología", "Medicación No Autorizada", 46310, "ROSFAR", 30000, "NO AUTORIZA POR FALTA DE DOCUMENTACION"],
    ],
  },
];
const extHoy = armarImportacionPedidos(hojasExtras, HOY);
const extManana = armarImportacionPedidos(hojasExtras, "2026-12-03");
check(
  extHoy.pedidos[0].afiliado.es_confidencial === true &&
    extHoy.pedidos[0].afiliado.codigo_confidencial === "XCDFF" &&
    extHoy.pedidos[1].afiliado.es_confidencial === true,
  "propaga confidencialidad y código HIV a filas previas del mismo DNI",
);
check(
  extHoy.pedidos[0].importacion_clave === extManana.pedidos[0].importacion_clave,
  "fila sin fecha conserva la misma importacion_clave entre días distintos",
);
check(extHoy.pedidos[2].estado === "en_autorizacion", "NO AUTORIZA no se interpreta como autorizado");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
