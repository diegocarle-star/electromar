// Pruebas de las reglas de corrección del importador de pedidos históricos (corte definitivo
// de la planilla). Sin base ni red. Todos los datos son inventados.
import { armarImportacionPedidos } from "./importar-pedidos/armar";
import { normalizarDrogueria } from "./importar-pedidos/droguerias";
import { NOMBRE_PROBLEMA_PEDIDO } from "./importar-pedidos/textos";
import { GRAVEDAD_PEDIDO, type PedidoImportable } from "./importar-pedidos/tipos";
import { validarLotePedidos } from "./importar-pedidos/validar-lote";
import type { HojaLeida } from "./importar/tipos";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.log("FALLA " + mensaje);
  }
};

const HOY = "2026-12-15";
const serial = (iso: string): number => {
  const [a, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
};

const ENC_CIERRE = [
  "AFILIADO", "CUIT / CUIL", "CUIl/CUiT TITULAR ", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICACION ", "CANTIDAD",
  "Fecha Recep pedido ", "FECHA MAIL PEDIDO", "ENVIO DROGUERIA", "PRESUPUESTO 1", "MONTO", "PRESUPUESTO 2", "MONTO ",
  "PRESUPUESTO 3", "MONTO  ", "PRECIO GUIA SILVIA BS.AS.", "FECHA DE COMPRA", "OBSERVACIONES", "DISPENSA INFORMADA POR PROVEEDOR ",
  "INFORMADO A DPTO COBERTURAS ", "INFORMACION DE ENTREGA AL AFILIADO", "MEDICACION RETIRADA", "AUTORIZA COMPRA ", "",
];
const ENC_AUTORIZ = [
  "AFILIADO", "CUIT / CUIL", "OBRA SOCIAL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "CANTIDAD", "Fecha Recep pedido ",
  "PRESUPUESTO 1", "MONTO", "FECHA DE COMPRA", "OBSERVACIONES", "DISPENSA INFORMADA POR PROVEEDOR ", "INFORMADO A DPTO COBERTURAS ",
  "INFORMACION DE ENTREGA AL AFILIADO", "MEDICACION RETIRADA", "ESTADO ACTUAL",
];

let contador = 0;
// Cada fila lleva un afiliado distinto (CUIL de prueba sin dígito verificador estricto: se usa DNI de 8 dígitos).
function fila(encabezado: string[], valores: Record<string, unknown>): unknown[] {
  contador += 1;
  const base: Record<string, unknown> = {
    AFILIADO: `APELLIDO INVENTADO ${contador}`,
    "CUIT / CUIL": 30000000 + contador,
    DIAGNOSTICO: "Diagnóstico Inventado",
    "MEDICACION ": `Medicación Inventada ${contador}`,
    "MEDICAMENTO/INSUMO": `Medicación Inventada ${contador}`,
    "Fecha Recep pedido ": serial("2026-10-01"),
  };
  const todo = { ...base, ...valores };
  return encabezado.map((h) => todo[h] ?? null);
}
const hoja = (nombre: string, encabezado: string[], filas: unknown[][]): HojaLeida => ({ nombre, filas: [encabezado, ...filas] });
const armar = (h: HojaLeida) => armarImportacionPedidos([h], HOY);
const avisosDe = (r: ReturnType<typeof armar>, tipo: string) => r.problemas.filter((p) => p.tipo === tipo).length;
const obs = (p: PedidoImportable) => p.observaciones ?? "";

// --- Regla 1: AUTORIZ DISPENSA, la fecha de "dispensa informada" es la de compra ---
const aut = armar(
  hoja("AUTORIZ DISPENSA", ENC_AUTORIZ, [
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": serial("2026-10-20"), "INFORMACION DE ENTREGA AL AFILIADO": "INFORMADO AL AFILIADO 22/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": serial("2026-10-21") }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": serial("2026-10-20"), "MEDICACION RETIRADA": "ENTREGADO 25/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": "RETIRA EN FARMACIA DEL CENTRO" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "FECHA DE COMPRA": serial("2026-10-10"), "DISPENSA INFORMADA POR PROVEEDOR ": serial("2026-10-20") }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "ESTADO ACTUAL": "DISPONIBLE PARA RETIRAR EN FARMACIA NORTE" }),
  ]),
);
const [a1, a2, a3, a4, a5, a6] = aut.pedidos;
check(a1.estado === "disponible" && a1.fecha_autorizacion === "2026-10-20" && a1.fecha_dispensa === null, "AUTORIZ: fecha en dispensa informada + aviso al afiliado = disponible, y esa fecha es la de compra");
check(a2.estado === "adjudicado" && a2.fecha_autorizacion === "2026-10-21", "AUTORIZ: una fecha sola en dispensa informada no pasa a disponible");
check(a3.estado === "dispensado" && a3.fecha_dispensa === "2026-10-25" && a3.fecha_autorizacion === "2026-10-20", "AUTORIZ: medicación retirada = dispensado con la fecha de retiro");
check(a4.estado === "disponible" && a4.fecha_autorizacion === null, "AUTORIZ: texto de dispensa se mantiene como disponible");
check(a5.fecha_autorizacion === "2026-10-10" && a5.estado === "adjudicado", "AUTORIZ: si la fecha de compra es válida no se pisa");
check(a6.estado === "disponible" && /NORTE/i.test(a6.lugar_entrega ?? ""), "AUTORIZ: estado actual DISPONIBLE sigue funcionando y el lugar sale del texto");
check(aut.pedidos.every((p) => !/^\d{5}$/.test(p.lugar_entrega ?? "")), "AUTORIZ: un número de serie nunca es lugar de entrega");

// --- Regla 2: CIERRE con títulos cambiados, se clasifica por contenido ---
const cierre = armar(
  hoja("OK DISPENSA - CIERRE", ENC_CIERRE, [
    fila(ENC_CIERRE, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": "DISPENSA FCIA CENTRAL - N° 1234 - 20/10/2026", "INFORMACION DE ENTREGA AL AFILIADO": "ENVIADA FACTURA A TESORERIA - 21/10/2026", "INFORMADO A DPTO COBERTURAS ": "SE OTORGA A C&C POR PRECIO" }),
    fila(ENC_CIERRE, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "DISPENSA INFORMADA POR PROVEEDOR ": "ENVIO A DOMICILIO - 20/10/2026", "INFORMACION DE ENTREGA AL AFILIADO": "INFORMADO AL AFILIADO 22/10", "INFORMADO A DPTO COBERTURAS ": "INFORMADO POR MAIL A COBERTURAS - 23/10/2026 10:00hs", "MEDICACION RETIRADA": "INFORMADO AL AFILIADO 22/10/2026- ENTREGADO 25/10" }),
    fila(ENC_CIERRE, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, "INFORMACION DE ENTREGA AL AFILIADO": "ABONADO POR TESORERIA", "INFORMADO A DPTO COBERTURAS ": "SI" }),
  ]),
);
const [c1, c2, c3] = cierre.pedidos;
check(c1.factura_recibida === true && obs(c1).includes("ENVIADA FACTURA A TESORERIA") && !(c1.lugar_entrega ?? "").includes("FACTURA"), "CIERRE: un texto de facturación marca factura_recibida y va a observaciones, nunca a entrega");
check(c1.lugar_entrega === "FCIA CENTRAL", `CIERRE: el lugar es la farmacia de "dispensa informada" (obtuvo ${c1.lugar_entrega})`);
check(c1.informado_coberturas === false, "CIERRE: la frase de adjudicación en INFORMADO A DPTO no cuenta como informado");
check(c2.factura_recibida === false && c2.informado_coberturas === true && c2.lugar_entrega === "Domicilio del afiliado", "CIERRE: entrega al afiliado no es factura; informado por mail cuenta; el lugar es domicilio");
check(obs(c2).includes("ENTREGADO 25/10") && obs(c2).includes("INFORMADO AL AFILIADO 22/10"), "CIERRE: medicación retirada y entrega quedan en observaciones");
check(c3.factura_recibida === true && c3.informado_coberturas === true && c3.lugar_entrega === null, "CIERRE: abonado = factura; 'SI' sigue contando como informado; sin lugar identificable queda vacío");

// --- Regla 3: ganadora real ---
const ENC_P = ENC_CIERRE;
const gan = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 150000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 120000, OBSERVACIONES: "SE OTORGA A C&C POR PRECIO---ROSFAR NO COTIZA" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, "PRESUPUESTO 2": "ROSFAR", "MONTO ": 200000, OBSERVACIONES: "SE OTORGA A ROSFAR POR ENTREGA INMEDIATA" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, OBSERVACIONES: "SE OTORGA A DIVARO POR PRECIO" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 120000, OBSERVACIONES: "SE OTORGA A C&C Y ROSFAR" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 90000, OBSERVACIONES: "NO SE OTORGA A C&C" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 90000, OBSERVACIONES: "Revisar con auditoría" }),
    fila(ENC_P, { "PRESUPUESTO 1": "GLM GROUP - PAMPA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 90000, "INFORMADO A DPTO COBERTURAS ": "SE OTORGA A C&C POR PRECIO", OBSERVACIONES: "SE OTORGA A C&C POR PRECIO" }),
  ]),
);
const [g1, g2, g3, g4, g5, g6, g7] = gan.pedidos;
check(g1.cotizacion_adjudicada_indice === 1 && g1.monto_adjudicado === 120000 && g1.motivo_eleccion === null, "GANADORA: la frase nombra a la segunda (más barata): se adjudica a ella, sin motivo");
check(g2.cotizacion_adjudicada_indice === 1 && g2.monto_adjudicado === 200000 && (g2.motivo_eleccion ?? "").includes("ENTREGA INMEDIATA"), "GANADORA: si no es la más barata el motivo sale de la frase");
check(
  g3.cotizacion_adjudicada_indice === null && g3.monto_adjudicado === null && (g3.motivo_eleccion ?? "").includes("DIVARO") && avisosDe(gan, "adjudicacion_sin_importe") === 1,
  "GANADORA: nombra una droguería sin importe: sin monto adjudicado, con aviso y la frase en el motivo",
);
check(obs(g3).startsWith("A corregir: falta el importe de Divaro, la droguería que ganó."), "GANADORA: sin importe: la observación empieza con lo que hay que corregir");
check([g1, g2, g4, g5, g6, g7].every((g) => !obs(g).includes("A corregir")), "GANADORA: con importe no se agrega la observación a corregir");
check(g4.cotizacion_adjudicada_indice === 0 && g5.cotizacion_adjudicada_indice === 0 && avisosDe(gan, "adjudicacion_dudosa") === 2, "GANADORA: varias o negada: se mantiene la primera y se avisa adjudicacion_dudosa");
check(g6.cotizacion_adjudicada_indice === 0 && avisosDe(gan, "adjudicacion_dudosa") === 2, "GANADORA: sin frase de adjudicación no hay aviso");
check(g7.cotizacion_adjudicada_indice === 1 && obs(g7).split("SE OTORGA A C&C POR PRECIO").length === 2, "GANADORA: la frase repetida en dos columnas se guarda una sola vez");

// --- Regla 4: cotizaciones 4.ª, 5.ª… en texto ---
const ext = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "20 de JUNIO $12.312.846,40---DIVARO $ 13.407.486,00" }),
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "ROSFAR NO COTIZA" }),
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "COFARSUR / SUIZO - NO COTIZA" }),
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "C&C COTIZA ALGO $ 5.000,00 Y ROSFAR TAMBIEN" }),
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "ROSFAR NO COTIZA", "AUTORIZA COMPRA ": "ROSFAR $ 99.000,00" }),
  ]),
);
const [e1, e2, e3, e4, e5] = ext.pedidos;
const imp = (p: PedidoImportable, d: string) => p.cotizaciones.find((c) => c.drogueria === d);
check(e1.cotizaciones.length === 3 && imp(e1, "20 de Junio")?.importe === 12312846.4 && imp(e1, "Divaro")?.importe === 13407486 && obs(e1).includes("20 de JUNIO $12.312.846,40"), "TEXTO: droguería conocida + importe se vuelve cotización y el texto queda en observaciones");
check(e2.cotizaciones.length === 2 && imp(e2, "Rosfar")?.estado === "no_cotiza" && imp(e2, "Rosfar")?.importe === null, "TEXTO: 'ROSFAR NO COTIZA' crea una cotización no_cotiza");
check(imp(e3, "Cofarsur")?.estado === "no_cotiza" && imp(e3, "Suizo Argentina")?.estado === "no_cotiza", "TEXTO: 'A / B - NO COTIZA' alcanza a las dos");
check(e4.cotizaciones.length === 1, "TEXTO: ante la duda ('C&C COTIZA algo $…') no se crea nada");
check(e5.cotizaciones.filter((c) => c.drogueria === "Rosfar").length === 1, "TEXTO: no se repite una droguería ya cargada");
check(ext.pedidos.every((p) => p.cotizaciones.length <= 10), "TEXTO: nunca más de 10 cotizaciones por pedido");
const loteExt = ext.pedidos.map((p, i) => ({ ...p, importacion_clave: `imp:extra${i}x` }));
check(validarLotePedidos(loteExt), "TEXTO: el lote con cotizaciones del texto pasa la validación del cliente");

// --- Regla 4 (cuidado): un importe con algo pegado no es claro y no se toma ---
const pegado = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, OBSERVACIONES: "ROSFAR $99,9M --COFARSUR $999-999 --SUIZO $ 999.999,999 --LIDER $9,999 ,999.99 --DIVARO ($ 13.407.486,00)" }),
  ]),
);
const [pg] = pegado.pedidos;
check(
  !imp(pg, "Rosfar") && !imp(pg, "Cofarsur") && !imp(pg, "Suizo Argentina") && !imp(pg, "Droguería Líder") && imp(pg, "Divaro")?.importe === 13407486,
  "TEXTO: no se toma un importe con letra o guion pegados; el importe entre paréntesis sí",
);

// --- Medicación de un carácter reemplazada por el diagnóstico: lo que decía la celda no se pierde ---
const inf = armar(hoja("OK DISPENSA - CIERRE", ENC_P, [fila(ENC_P, { "MEDICACION ": "x", "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000 })]));
check(inf.pedidos[0].item.descripcion.startsWith("Sin detalle (") && obs(inf.pedidos[0]).includes("Medicacion: x"), "NADA SE PIERDE: la medicación demasiado corta queda en observaciones aunque se infiera del diagnóstico");

// --- Regla 5: fecha de dispensa coherente ---
const fd = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { "Fecha Recep pedido ": serial("2025-12-01"), "FECHA DE COMPRA": serial("2025-12-20"), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000, "DISPENSA INFORMADA POR PROVEEDOR ": "ENTREGA EN FARMACIA DEL CENTRO 05/01" }),
    fila(ENC_P, { "Fecha Recep pedido ": serial("2026-03-01"), "FECHA DE COMPRA": serial("2026-03-10"), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000, "DISPENSA INFORMADA POR PROVEEDOR ": serial("2025-03-12") }),
    fila(ENC_P, { "Fecha Recep pedido ": serial("2026-03-01"), "FECHA DE COMPRA": serial("2026-03-10"), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000, "DISPENSA INFORMADA POR PROVEEDOR ": "ENTREGADO 15/03" }),
    fila(ENC_P, { "Fecha Recep pedido ": serial("2026-12-10"), "FECHA DE COMPRA": serial("2026-12-12"), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000, "DISPENSA INFORMADA POR PROVEEDOR ": "ENTREGA 03/01" }),
  ]),
);
const [f1, f2, f3, f4] = fd.pedidos;
check(f1.fecha_dispensa === "2026-01-05", `FECHA DISPENSA: compra en diciembre y entrega en enero toma el año siguiente (obtuvo ${f1.fecha_dispensa})`);
check(f2.fecha_dispensa === null && obs(f2).includes("12/03/2025"), "FECHA DISPENSA: anterior a la recepción queda vacía y la fecha original va a observaciones");
check(f3.fecha_dispensa === "2026-03-15", "FECHA DISPENSA: sin año toma el de la compra");
check(f4.fecha_dispensa === null, "FECHA DISPENSA: si el año siguiente queda en el futuro, queda vacía");
check(
  fd.problemas.filter((p) => p.tipo === "fecha_dispensa_dudosa").map((p) => p.fila).join(",") === "3,5",
  "FECHA DISPENSA: avisa fecha_dispensa_dudosa con hoja y fila de las dudosas",
);

// --- Regla 6: posible duplicado ---
const dup = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { AFILIADO: "REPETIDO INVENTADO", "CUIT / CUIL": 31111111, "MEDICACION ": "Insulina Inventada", "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000, "DISPENSA INFORMADA POR PROVEEDOR ": "ENTREGADO 05/10" }),
    fila(ENC_P, { AFILIADO: "REPETIDO INVENTADO", "CUIT / CUIL": 31111111, "MEDICACION ": "Insulina Inventada" }),
    fila(ENC_P, { AFILIADO: "OTRO INVENTADO", "CUIT / CUIL": 31111112, "MEDICACION ": "Insulina Inventada" }),
  ]),
);
check(dup.pedidos.length === 3 && avisosDe(dup, "posible_duplicado") === 0, "DUPLICADO: dos cerrados iguales no son 'abierto + cerrado'");
const dup2 = armarImportacionPedidos(
  [
    hoja("EN PROCESO PEDIDOS", ENC_P, [fila(ENC_P, { AFILIADO: "REPETIDO INVENTADO", "CUIT / CUIL": 31111111, "MEDICACION ": "Insulina Inventada" })]),
    hoja("OK DISPENSA - CIERRE", ENC_P, [fila(ENC_P, { AFILIADO: "REPETIDO INVENTADO", "CUIT / CUIL": 31111111, "MEDICACION ": "Insulina Inventada" })]),
  ],
  HOY,
);
check(
  dup2.pedidos.length === 2 && dup2.problemas.filter((p) => p.tipo === "posible_duplicado").length === 2 && dup2.origenes.length === 2 && dup2.origenes[1].hoja === "OK DISPENSA - CIERRE" && dup2.origenes[1].fila === 2,
  "DUPLICADO: abierto + cerrado con mismo afiliado, medicación y recepción: aviso en las dos filas, se importan igual",
);

// --- Regla 7: variantes de droguerías ---
const alb = normalizarDrogueria("ALBION");
const alb2 = normalizarDrogueria("Albión");
check(alb.tipo === "ok" && alb2.tipo === "ok" && alb.nombre === alb2.nombre, "DROGUERÍAS: Albion y Albión son la misma");
const bcb = normalizarDrogueria("BC&B INSUMOS");
const bcm = normalizarDrogueria("BC&B MEDICAL");
check(bcb.tipo === "ok" && bcm.tipo === "ok" && bcb.nombre !== bcm.nombre, "DROGUERÍAS: las variantes dudosas (BC&B Insumos / Medical) no se unifican");

// --- Regla 8: nada se pierde ---
const ENC_PERDIDA = [...ENC_CIERRE.slice(0, 24), "GA", ""];
const per = armar(
  hoja("OK DISPENSA - CIERRE", ENC_PERDIDA, [
    fila(ENC_PERDIDA, {
      "ENVIO DROGUERIA": "LISTADO COMPLETO", "PRESUPUESTO 1": "C&C MEDICAL", MONTO: "SEGUN PPTO", "MEDICACION RETIRADA": "ENTREGADO 25/10",
      "AUTORIZA COMPRA ": "WHATSAPP A COBERTURAS", GA: "dato ga", "": "texto sin titulo", "FECHA DE COMPRA": "fecha rara", "PRECIO GUIA SILVIA BS.AS.": "consultar",
      "INFORMADO A DPTO COBERTURAS ": "INFORMADO POR MAIL",
    }),
  ]),
);
const [pe] = per.pedidos;
const esperadas = ["LISTADO COMPLETO", "ENTREGADO 25/10", "dato ga", "texto sin titulo", "fecha rara", "consultar", "INFORMADO POR MAIL"];
check(esperadas.every((t) => obs(pe).includes(t)), `NADA SE PIERDE: cada texto sin campo propio está en observaciones (faltan: ${esperadas.filter((t) => !obs(pe).includes(t)).join(" ; ")})`);
check(pe.autorizado_por_texto === "WHATSAPP A COBERTURAS" && !obs(pe).includes("WHATSAPP"), "NADA SE PIERDE: lo que ya tiene campo propio no se repite en observaciones");
check(/Columna \d+: texto sin titulo/.test(obs(pe)) && /Ga: dato ga/.test(obs(pe)), "NADA SE PIERDE: la nota lleva el título de la columna (o su número si no tiene)");
const larga = armar(hoja("OK DISPENSA - CIERRE", ENC_CIERRE, [fila(ENC_CIERRE, { OBSERVACIONES: "texto largo ".repeat(300), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1 })]));
check(avisosDe(larga, "texto_largo") === 1 && obs(larga.pedidos[0]).length <= 2000, "NADA SE PIERDE: si no entra en la base se recorta y se avisa texto_largo");

// --- Regla 9: RICHARDET, un valor suelto en una columna de fecha ---
const ENC_RICH = ["AFILIADO", "CUIT / CUIL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "FECHA MAIL PEDIDO", "FECHA MAIL PEDIDO", "VALOR REFERENCIAL 1", "MONTO", "FECHA DE ENVIO", "AUTORIZA PRESUPUESTO"];
const ric2 = armar(
  hoja("RICHARDET", ENC_RICH, [
    [`RICH INVENTADO`, 32000001, "Diag", "Medicación Richardet", null, 1, "MEDITERRANEA", 5000, serial("2026-10-05"), "AUTORIZA PRESUPUESTO"],
  ]),
);
const [r1] = ric2.pedidos;
check(r1.estado === "adjudicado" && /Fecha mail pedido: 1/.test(obs(r1)) && avisosDe(ric2, "fecha_ilegible") === 1, "RICHARDET: un '1' en la segunda fecha de mail se conserva con su título y avisa; el pedido comprado sigue adjudicado");

// --- Regla 10: textos de los avisos nuevos y pedidos válidos para la base ---
const NUEVOS = ["adjudicacion_dudosa", "adjudicacion_sin_importe", "fecha_dispensa_dudosa", "posible_duplicado"] as const;
check(NUEVOS.every((t) => NOMBRE_PROBLEMA_PEDIDO[t].length > 20 && GRAVEDAD_PEDIDO[t] === "aviso"), "AVISOS: cada aviso nuevo tiene texto y es de gravedad aviso");
check(NUEVOS.every((t) => !/\b(tu|tus|usted)\b/i.test(NOMBRE_PROBLEMA_PEDIDO[t])), "AVISOS: los textos no usan tuteo ni usted");
const todos = [...aut.pedidos, ...cierre.pedidos, ...gan.pedidos, ...fd.pedidos, ...per.pedidos, ...ric2.pedidos].map((p, i) => ({ ...p, importacion_clave: `imp:valido${i}xx` }));
check(validarLotePedidos(todos.slice(0, 100)), "VALIDACIÓN: los pedidos armados por las reglas nuevas pasan validarLotePedidos");
check(aut.origenes.length === aut.pedidos.length && aut.origenes[0].hoja === "AUTORIZ DISPENSA" && aut.origenes[0].fila === 2, "ORIGEN: cada pedido conserva hoja y fila");

// =====================================================================
// Arreglos de la revisión (15/12): fecha de entrega, Mediterránea, importes tras guion,
// fecha incoherente y estado entregado. Datos inventados.
// =====================================================================
const DISP = "DISPENSA INFORMADA POR PROVEEDOR ";
const ENTREGA = "INFORMACION DE ENTREGA AL AFILIADO";
const BASE_CIERRE = { "Fecha Recep pedido ": serial("2026-10-01"), "FECHA DE COMPRA": serial("2026-10-10"), "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000 };

// --- Arreglo 1: la fecha de dispensa es la de "ENTREGADO" al afiliado ---
const ent = armar(
  hoja("OK DISPENSA - CIERRE", ENC_CIERRE, [
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "DISPENSA FCIA CENTRAL - 12/10/2026", [ENTREGA]: "ENTREGADO AL AFILIADO 25/10" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "ENVIO 12/10/2026", "MEDICACION RETIRADA": "INFORMADO AL AFILIADO 22/10/2026- ENTREGADA 26/10/26" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "ENVIO 12/10/2026", [ENTREGA]: "ENTREGADO 31/02" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "ENVIO 12/10/2026", [ENTREGA]: "ENTREGADO 05/09" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "ENVIO 12/10/2026", [ENTREGA]: "NO ENTREGADO 25/10" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "Fecha Recep pedido ": serial("2025-12-01"), "FECHA DE COMPRA": serial("2025-12-20"), [DISP]: "ENVIO 22/12/2025", [ENTREGA]: "ENTREGADO 05/01" }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, [DISP]: "ENVIO 12/10/2026", [ENTREGA]: "ENTREGADO CON 25 CAJAS EN TOTAL" }),
  ]),
);
const fechasEnt = ent.pedidos.map((p) => p.fecha_dispensa);
check(fechasEnt[0] === "2026-10-25", `ENTREGADO: la fecha de entrega al afiliado gana a la de dispensa informada (obtuvo ${fechasEnt[0]})`);
check(fechasEnt[1] === "2026-10-26", `ENTREGADO: lee 'ENTREGADA' de medicación retirada con año de dos cifras y no la primera fecha de la celda (obtuvo ${fechasEnt[1]})`);
check(fechasEnt[2] === "2026-10-12" && fechasEnt[3] === "2026-10-12", `ENTREGADO: si la fecha de entrega es ilegible o incoherente siguen las candidatas de antes (obtuvo ${fechasEnt[2]} y ${fechasEnt[3]})`);
check(fechasEnt[4] === "2026-10-12", `ENTREGADO: 'NO ENTREGADO' no es una entrega (obtuvo ${fechasEnt[4]})`);
check(fechasEnt[5] === "2026-01-05", `ENTREGADO: sin año toma el de la compra o el siguiente (obtuvo ${fechasEnt[5]})`);
check(fechasEnt[6] === "2026-10-12", `ENTREGADO: sin fecha pegada a la palabra no cambia nada (obtuvo ${fechasEnt[6]})`);

// --- Arreglo 5: un ENTREGADO cumplido en la entrega al afiliado es dispensado ---
const est = armar(
  hoja("AUTORIZ DISPENSA", ENC_AUTORIZ, [
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "ENTREGADO 25/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "PARA ENTREGAR 25/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "A ENTREGAR EL 25/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "SE ENTREGA EL 25/10" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "NO ENTREGADO TODAVIA" }),
    fila(ENC_AUTORIZ, { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 100000, [DISP]: serial("2026-10-20"), [ENTREGA]: "A SER ENTREGADO 25/10" }),
  ]),
);
check(est.pedidos[0].estado === "dispensado" && est.pedidos[0].fecha_dispensa === "2026-10-25", `ENTREGADO: en AUTORIZ DISPENSA 'ENTREGADO 25/10' en la entrega es dispensado con esa fecha (obtuvo ${est.pedidos[0].estado} ${est.pedidos[0].fecha_dispensa})`);
check(est.pedidos.slice(1).every((p) => p.estado === "disponible" && p.fecha_dispensa === null), `ENTREGADO: 'para entregar', 'a entregar', 'se entrega el', 'no entregado' y 'a ser entregado' siguen disponibles (${est.pedidos.slice(1).map((p) => p.estado).join(",")})`);

// --- Arreglo 2: Mediterránea y Mediterránea CBA son la misma droguería ---
const mc = normalizarDrogueria("MEDITERRANEA CBA");
const mn = normalizarDrogueria("Mediterránea");
const mo = normalizarDrogueria("MEDITERRANEA CORDOBA");
check(mc.tipo === "ok" && mn.tipo === "ok" && mo.tipo === "ok" && mc.nombre === "Mediterránea" && mn.nombre === mc.nombre && mo.nombre === mc.nombre, "MEDITERRÁNEA: con o sin CBA es una sola droguería");
const med = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { ...BASE_CIERRE, "PRESUPUESTO 1": "MEDITERRANEA CBA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 120000, OBSERVACIONES: "SE OTORGA A MEDITERRANEA POR PRECIO" }),
    fila(ENC_P, { ...BASE_CIERRE, "PRESUPUESTO 1": "MEDITERRANEA", MONTO: 100000, "PRESUPUESTO 2": "C&C MEDICAL", "MONTO ": 120000, OBSERVACIONES: "SE OTORGA A MEDITERRANEA CBA POR PRECIO" }),
    fila(ENC_P, { ...BASE_CIERRE, "PRESUPUESTO 1": "MEDITERRANEA", MONTO: 100000, "PRESUPUESTO 2": "MEDITERRANEA CBA", "MONTO ": 90000 }),
    fila(ENC_P, { ...BASE_CIERRE, "PRESUPUESTO 1": "MEDITERRANEA", MONTO: 100000, "PRESUPUESTO 2": "MEDITERRANEA CBA", "MONTO ": 90000, "PRESUPUESTO 3": "MEDITERR", "MONTO  ": 80000 }),
    fila(ENC_P, { ...BASE_CIERRE, "PRESUPUESTO 1": "MEDITERRANEA", MONTO: 100000, OBSERVACIONES: "MEDITERRANEA CBA $ 95.000,00 --ROSFAR $ 99.000,00" }),
  ]),
);
const [m1, m2, m3, m4, m5] = med.pedidos;
check(m1.cotizacion_adjudicada_indice === 0 && m1.monto_adjudicado === 100000 && avisosDe(med, "adjudicacion_sin_importe") === 0, "MEDITERRÁNEA: la ganadora 'Mediterránea' con la droguería cargada como CBA queda adjudicada con su monto");
check(m2.cotizacion_adjudicada_indice === 0 && m2.monto_adjudicado === 100000, "MEDITERRÁNEA: la ganadora 'Mediterránea CBA' con la droguería cargada sin CBA queda adjudicada con su monto");
check(m3.cotizaciones.length === 2 && m3.cotizaciones.every((c) => c.drogueria === "Mediterránea") && new Set(m3.cotizaciones.map((c) => c.tipo_oferta)).size === 2, "MEDITERRÁNEA: dos ofertas de las dos variantes no se pierden (una marca y una alternativo)");
check(m4.cotizaciones.length === 2 && obs(m4).includes("Otra oferta Mediterránea: 80000"), "MEDITERRÁNEA: una tercera oferta de la misma droguería queda en observaciones");
check(m5.cotizaciones.filter((c) => c.drogueria === "Mediterránea").length === 1 && imp(m5, "Rosfar")?.importe === 99000 && obs(m5).includes("MEDITERRANEA CBA $ 95.000,00"), "MEDITERRÁNEA: la oferta repetida en el texto no duplica la de la columna y el texto queda en observaciones");

// --- Arreglo 3: "A - B $precio" no pierde la cotización de B ---
const guion = armar(
  hoja("OK DISPENSA - CIERRE", ENC_P, [
    fila(ENC_P, { ...BASE_CIERRE, OBSERVACIONES: "ROSFAR - DIVARO $ 13.407.486,00" }),
    fila(ENC_P, { ...BASE_CIERRE, OBSERVACIONES: "COFARSUR / SUIZO - 20 de JUNIO $ 8.000,00" }),
    fila(ENC_P, { ...BASE_CIERRE, OBSERVACIONES: "ROSFAR - COFARSUR - NO COTIZA" }),
    fila(ENC_P, { ...BASE_CIERRE, OBSERVACIONES: "ROSFAR NO COTIZA - DIVARO $ 5.000,00" }),
  ]),
);
const [h1, h2, h3, h4] = guion.pedidos;
check(imp(h1, "Divaro")?.importe === 13407486 && !imp(h1, "Rosfar"), "GUION: 'A - B $precio' crea la cotización de B y no inventa la de A");
check(imp(h2, "20 de Junio")?.importe === 8000 && !imp(h2, "Cofarsur") && !imp(h2, "Suizo Argentina"), "GUION: en 'A / B - C $precio' solo C tiene importe");
check(imp(h3, "Rosfar")?.estado === "no_cotiza" && imp(h3, "Cofarsur")?.estado === "no_cotiza", "GUION: 'A - B - NO COTIZA' sigue alcanzando a las dos");
check(imp(h4, "Rosfar")?.estado === "no_cotiza" && imp(h4, "Divaro")?.importe === 5000, "GUION: 'A NO COTIZA - B $precio' crea las dos");

// --- Arreglo 4: aviso fecha_incoherente (la fecha no se corrige) ---
const inc = armar(
  hoja("OK DISPENSA - CIERRE", ENC_CIERRE, [
    fila(ENC_CIERRE, { ...BASE_CIERRE, "FECHA DE COMPRA": serial("2021-05-10") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "FECHA DE COMPRA": serial("2026-08-01") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "FECHA DE COMPRA": serial("2026-09-15") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "FECHA DE COMPRA": serial("2026-10-20") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "Fecha Recep pedido ": serial("2025-12-20"), "FECHA DE COMPRA": serial("2026-01-10") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "Fecha Recep pedido ": null, "FECHA DE COMPRA": serial("2021-05-10") }),
    fila(ENC_CIERRE, { ...BASE_CIERRE, "Fecha Recep pedido ": serial("2024-02-01"), "FECHA DE COMPRA": serial("2026-02-02") }),
  ]),
);
const marcadas = inc.problemas.filter((p) => p.tipo === "fecha_incoherente").map((p) => p.fila).join(",");
check(marcadas === "2,3,8", `INCOHERENTE: avisa compra 2021 con recepción 2026, compra 60 días antes y año que no cierra (filas ${marcadas})`);
check(inc.pedidos[0].fecha_autorizacion === "2021-05-10" && inc.pedidos[1].fecha_autorizacion === "2026-08-01", "INCOHERENTE: la fecha no se corrige: se importa igual");
const filasMarcadas = new Set(marcadas.split(",").map(Number));
check(
  inc.pedidos.every((p, i) => /^Así estaba en el Excel: recepción \d{2}\/\d{2}\/\d{4} y compra \d{2}\/\d{2}\/\d{4}\./.test(obs(p)) === filasMarcadas.has(inc.origenes[i].fila)),
  "INCOHERENTE: solo las marcadas llevan la observación de que las fechas estaban así en el Excel",
);
check(GRAVEDAD_PEDIDO.fecha_incoherente === "aviso" && NOMBRE_PROBLEMA_PEDIDO.fecha_incoherente.length > 20 && !/\b(tu|tus|usted)\b/i.test(NOMBRE_PROBLEMA_PEDIDO.fecha_incoherente), "INCOHERENTE: el aviso tiene texto en voseo y gravedad aviso");
check(validarLotePedidos(inc.pedidos.slice(0, 7).map((p, i) => ({ ...p, importacion_clave: `imp:incoh${i}xxx` }))), "INCOHERENTE: los pedidos con aviso pasan la validación del lote");

// --- Rendimiento: un texto largo y denso en droguerías no traba el reconocimiento ---
const denso = Array.from({ length: 700 }, (_, i) => ["ROSFAR", "COFARSUR", "SUIZO", "DIVARO", "LIDER"][i % 5]).join(" / ").slice(0, 2600) + " - " + "ROSFAR - DIVARO $ 1.000,00 ".repeat(100).slice(0, 2500);
const inicioDenso = Date.now();
const largoTexto = armar(hoja("OK DISPENSA - CIERRE", ENC_P, [fila(ENC_P, { ...BASE_CIERRE, OBSERVACIONES: denso })]));
const msDenso = Date.now() - inicioDenso;
check(denso.length >= 4900 && largoTexto.pedidos.length === 1 && msDenso < 3000 && largoTexto.pedidos[0].cotizaciones.length <= 10, `RENDIMIENTO: un texto de ${denso.length} caracteres se arma en ${msDenso} ms`);

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
