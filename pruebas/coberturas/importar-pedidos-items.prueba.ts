// Pruebas de la reinterpretación del Excel de pedidos: porcentaje de auditoría, cantidad como
// presentación, comentarios de celda, varios medicamentos, columnas corridas, estado, adjudicación
// sin importe, compra no realizada y celdas combinadas. Sin base ni red. Todos los datos son inventados.
import { armarImportacionPedidos } from "./importar-pedidos/armar";
import { hashClaveImportacion } from "./importar-pedidos/parsear";
import { ajustarHojaExcel } from "./importar-pedidos/hoja-excel";
import { NOMBRE_PROBLEMA_PEDIDO } from "./importar-pedidos/textos";
import { GRAVEDAD_PEDIDO, type PedidoImportable } from "./importar-pedidos/tipos";
import { validarLotePedidos } from "./importar-pedidos/validar-lote";
import type { HojaLeida } from "./importar/tipos";
import { armarResumenItemsCorto } from "./pedidos-vista";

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

const DISP = "DISPENSA INFORMADA POR PROVEEDOR";
const INFORMADO = "INFORMADO A DPTO COBERTURAS";
const ENTREGA = "INFORMACION DE ENTREGA AL AFILIADO";
const RETIRADA = "MEDICACION RETIRADA";
const AUT = "Cantidad Autorizada Auditoria Medica";
const ENC = [
  "AFILIADO", "CUIT / CUIL", "DIAGNOSTICO", "MEDICACION", "CANTIDAD", "LABORATORIO", AUT, "Fecha Recep pedido",
  "PRESUPUESTO 1", "MONTO", "PRESUPUESTO 2", "MONTO", "FECHA DE COMPRA", "OBSERVACIONES", DISP, INFORMADO, ENTREGA, RETIRADA, "ESTADO ACTUAL",
];
const col = (nombre: string) => ENC.indexOf(nombre);

let contador = 0;
// Las claves "MONTO" y "MONTO2" separan los dos importes (la planilla repite el título).
function fila(valores: Record<string, unknown>): unknown[] {
  contador += 1;
  const todo: Record<string, unknown> = {
    AFILIADO: `APELLIDO INVENTADO ${contador}`,
    "CUIT / CUIL": 33000000 + contador,
    DIAGNOSTICO: "Diagnóstico Inventado",
    MEDICACION: `Medicación Inventada ${contador}`,
    "Fecha Recep pedido": serial("2026-10-01"),
    ...valores,
  };
  let montos = 0;
  return ENC.map((h) => {
    if (h !== "MONTO") return todo[h] ?? "";
    montos += 1;
    return todo[montos === 1 ? "MONTO" : "MONTO2"] ?? "";
  });
}

type Comentarios = Record<number, Record<number, string>>;
const hoja = (nombre: string, filas: unknown[][], comentarios?: Comentarios): HojaLeida => ({ nombre, filas: [ENC, ...filas], comentarios });
const armar = (h: HojaLeida) => armarImportacionPedidos([h], HOY);
const cierre = (filas: unknown[][], comentarios?: Comentarios) => armar(hoja("OK DISPENSA - CIERRE", filas, comentarios));
const autoriz = (filas: unknown[][]) => armar(hoja("AUTORIZ DISPENSA", filas));
const avisosDe = (r: ReturnType<typeof armar>, tipo: string) => r.problemas.filter((p) => p.tipo === tipo).length;
const obs = (p: PedidoImportable) => p.observaciones ?? "";
const items = (p: PedidoImportable) => [p.item, ...(p.items_adicionales ?? [])];
const comentario = (cuerpo: string) => `======\nID#AAAB123\nPersona Inventada (2026-10-02 10:11:12)\n${cuerpo}`;
const PRECIO = { "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000 };
const COMPRA = { "FECHA DE COMPRA": serial("2026-10-10") };

// --- 1. El porcentaje de auditoría no es una cantidad ---
const aud = cierre(
  ["100%", "50%", "PARCIAL", "PACIAL", "SOLO PRESUP", "100% WP", "Con reparo", 3, "2 ENV", ""].map((v) => fila({ [AUT]: v, ...PRECIO })),
);
check(
  aud.pedidos.slice(0, 7).map((p) => p.cobertura_auditoria).join("|") === "100 %|50 %|Parcial|Parcial|Solo presupuesto|100 % WP|Con reparo",
  `AUDITORIA: cobertura normalizada (obtuvo ${aud.pedidos.map((p) => p.cobertura_auditoria).join("|")})`,
);
check(aud.pedidos.slice(0, 7).every((p) => p.item.cantidad === 1 && p.item.cantidad_autorizada === null), "AUDITORIA: un porcentaje o texto nunca es cantidad");
check(aud.pedidos.slice(0, 7).every((p) => !obs(p).includes("Autorizado auditoría") && !obs(p).includes("Cantidad autorizada")), "AUDITORIA: la columna consumida no va además a observaciones");
check(aud.pedidos[7].item.cantidad_autorizada === 3 && aud.pedidos[8].item.cantidad_autorizada === 2 && aud.pedidos[7].cobertura_auditoria === null, "AUDITORIA: un número o '2 ENV' sí es cantidad autorizada");
check(aud.pedidos[9].cobertura_auditoria === null && aud.pedidos[9].item.cantidad_autorizada === null, "AUDITORIA: vacía queda en null");

// --- 2. CANTIDAD suele ser la presentación ---
const cant = cierre(["X 30 Comp", 4, "2 ENV", "3 CAJAS", "4 JERINGAS", "180 Unidades", "6", "X 1 amp. 2 ml"].map((v) => fila({ CANTIDAD: v, ...PRECIO })));
const ic = cant.pedidos.map((p) => p.item);
check(ic.map((i) => i.cantidad).join(",") === "1,4,2,3,4,180,6,1", `CANTIDAD: solo un conteo claro es número (obtuvo ${ic.map((i) => i.cantidad).join(",")})`);
check(
  ic.map((i) => i.cantidad_texto).join("|") === ["X 30 Comp", null, "2 ENV", "3 CAJAS", "4 JERINGAS", "180 Unidades", null, "X 1 amp. 2 ml"].join("|"),
  `CANTIDAD: el texto original queda en cantidad_texto (obtuvo ${ic.map((i) => i.cantidad_texto).join("|")})`,
);
check(armarResumenItemsCorto({ descripcion: "Medicación", cantidad: 1, cantidadTexto: "X 30 Comp" }, 1) === "Medicación · X 30 Comp", "PANTALLA: se muestra cantidad_texto en vez de × 1");
check(armarResumenItemsCorto({ descripcion: "Medicación", cantidad: 2, cantidadTexto: null }, 1) === "Medicación × 2", "PANTALLA: sin cantidad_texto se muestra el número");

// --- 3a. Comentario en MEDICACION: cada línea útil es un ítem ---
const M = col("MEDICACION");
const multi = cierre(
  [
    fila({ MEDICACION: "Ver planilla", CANTIDAD: "X 10", LABORATORIO: "Lab Inventado", [AUT]: "100%", ...PRECIO }),
    fila({ MEDICACION: "VER COMENTARIO", ...PRECIO }),
    fila({ MEDICACION: "Droga Única Inventada", CANTIDAD: 2, ...PRECIO }),
  ],
  {
    1: { [M]: comentario("* Droga Alfa 10 mg (2 env)\n- 3 ampollas Droga Beta\n• Droga Gama (x4 unidades)\n*) Droga Delta (5 cajas)\nDroga Épsilon 20 mg") },
    2: { [M]: comentario("Droga Zeta 5 mg") },
    3: { [M]: comentario("Entregar de mañana") },
  },
);
const [mu1, mu2, mu3] = multi.pedidos;
check(
  items(mu1).map((i) => i.descripcion).join("|") === "Droga Alfa 10 mg (2 env)|3 ampollas Droga Beta|Droga Gama (x4 unidades)|Droga Delta (5 cajas)|Droga Épsilon 20 mg",
  `COMENTARIO: un ítem por línea, sin viñeta ni encabezados (obtuvo ${items(mu1).map((i) => i.descripcion).join("|")})`,
);
check(items(mu1).map((i) => i.cantidad).join(",") === "2,3,4,5,1" && items(mu1)[4].cantidad_texto === "Ver detalle", "COMENTARIO: cantidad por línea; sin conteo queda 'Ver detalle'");
check(items(mu1).every((i) => i.laboratorio === "Lab Inventado" && i.cantidad_autorizada === null), "COMENTARIO: el laboratorio único va en todos los ítems");
check(obs(mu1).includes("Medicación en la planilla: Ver planilla") && obs(mu1).includes("X 10") && !obs(mu1).includes("ID#"), "COMENTARIO: la celda original queda en observaciones");
check(items(mu2).length === 1 && mu2.item.descripcion === "Droga Zeta 5 mg", "COMENTARIO: con remisión, una sola línea también es el ítem");

// --- 3b. Una línea sin remisión ---
check(items(mu3).length === 1 && mu3.item.descripcion === "Droga Única Inventada" && obs(mu3).includes("Entregar de mañana") && !obs(mu3).includes("Persona Inventada"), "COMENTARIO: una línea sin remisión va a observaciones");

const muchas = cierre([fila({ MEDICACION: "VER DETALLE", ...PRECIO })], {
  1: { [M]: comentario(Array.from({ length: 33 }, (_, i) => `Droga Numerada ${i + 1}`).join("\n")) },
});
check(items(muchas.pedidos[0]).length === 30 && obs(muchas.pedidos[0]).includes("Droga Numerada 31") && avisosDe(muchas, "texto_largo") === 1, "COMENTARIO: tope de 30 ítems; el resto a observaciones con aviso");
const largaLinea = `Droga Larga ${"x".repeat(230)}`;
const larga = cierre([fila({ MEDICACION: "VER DETALLE", ...PRECIO })], { 1: { [M]: comentario(largaLinea) } });
check(larga.pedidos[0].item.descripcion.length <= 200 && obs(larga.pedidos[0]).includes(largaLinea) && avisosDe(larga, "texto_largo") === 1, "COMENTARIO: línea larga recortada, completa en observaciones");

// --- 3c. Comentario en autorizada u otra columna ---
const otras = cierre([fila({ [AUT]: "PARCIAL", OBSERVACIONES: "algo", ...PRECIO })], {
  1: { [col(AUT)]: comentario("Se autoriza solo la mitad"), [col("OBSERVACIONES")]: comentario("Nota inventada") },
});
check(obs(otras.pedidos[0]).startsWith("Detalle de auditoría: Se autoriza solo la mitad"), `COMENTARIO: el de auditoría va primero (obtuvo ${obs(otras.pedidos[0]).slice(0, 60)})`);
check(obs(otras.pedidos[0]).includes("Observaciones: Nota inventada"), "COMENTARIO: otra columna va con su etiqueta");

// --- 3d. Remite a un comentario que no está ---
const ausente = cierre([fila({ MEDICACION: "Medicación según detalle", ...PRECIO }), fila({ CANTIDAD: "VER COMENTARIO", ...PRECIO })]);
check(avisosDe(ausente, "detalle_ausente") === 2, "AUSENTE: avisa detalle_ausente");
check(ausente.pedidos.every((p) => obs(p).startsWith("A corregir: el Excel remite a un comentario que no está en el archivo") && p.item.cantidad_texto === "Sin detalle en el Excel"), "AUSENTE: observación primero y cantidad_texto");
check(GRAVEDAD_PEDIDO.detalle_ausente === "aviso" && NOMBRE_PROBLEMA_PEDIDO.detalle_ausente.length > 20, "AUSENTE: el aviso tiene texto y gravedad");

// --- 4. Varios medicamentos en la celda ---
const varios = cierre([
  fila({ MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "X 30 / 2 ENV", LABORATORIO: "Lab Inventado", ...PRECIO }),
  fila({ MEDICACION: "Alfadrina + Betadrina - Gamadrina", CANTIDAD: "1 / 2 / 3", ...PRECIO }),
  fila({ MEDICACION: "Droga Alfa 10/20 mg", CANTIDAD: "X 30", ...PRECIO }),
  fila({ MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "X 30", ...PRECIO }),
  fila({ MEDICACION: "Alfadrina 5 mg/ml", CANTIDAD: "1/2", ...PRECIO }),
]);
const [v1, v2, v3, v4, v5] = varios.pedidos;
check(items(v1).map((i) => `${i.descripcion};${i.cantidad};${i.cantidad_texto}`).join("|") === "Droga Alfa;1;X 30|Droga Beta;2;2 ENV", "VARIOS: un ítem por medicamento con su cantidad");
check(items(v1).every((i) => i.laboratorio === "Lab Inventado"), "VARIOS: laboratorio en todos");
check(items(v2).map((i) => i.cantidad).join(",") === "1,2,3", "VARIOS: separa por + y por guion");
check([v3, v4, v5].every((p) => items(p).length === 1) && v4.item.descripcion === "Droga Alfa / Droga Beta" && v4.item.cantidad_texto === "X 30", "VARIOS: ante la duda no se separa");
const clavesVarios = cierre([fila({ AFILIADO: "REPETIDO UNO", "CUIT / CUIL": 34000000, MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "1 / 2" })]).pedidos[0];
const claveJunta = cierre([fila({ AFILIADO: "REPETIDO UNO", "CUIT / CUIL": 34000000, MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "X 30" })]).pedidos[0];
check(clavesVarios.importacion_clave === claveJunta.importacion_clave, "VARIOS: la clave de importación usa el texto de la celda");
const dup = armarImportacionPedidos(
  [
    hoja("EN PROCESO PEDIDOS", [fila({ "CUIT / CUIL": 34000001, MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "1 / 2" })]),
    hoja("OK DISPENSA - CIERRE", [fila({ "CUIT / CUIL": 34000001, MEDICACION: "Droga Alfa / Droga Beta", CANTIDAD: "X 30" })]),
  ],
  HOY,
);
check(avisosDe(dup, "posible_duplicado") === 2, "VARIOS: los duplicados usan el texto de la celda");

// --- 5. Columnas corridas en OK DISPENSA - CIERRE ---
const corr = cierre([
  fila({ ...PRECIO, [DISP]: serial("2026-10-12"), [INFORMADO]: "Se otorga a C&C por precio", [RETIRADA]: "ENTREGADO 20/10" }),
  fila({ ...PRECIO, [DISP]: serial("2026-10-12") }),
]).pedidos;
check(corr[0].fecha_autorizacion === "2026-10-12" && corr[0].fecha_dispensa === "2026-10-20", "CORRIDAS: la fecha de dispensa informada es la de compra");
check(corr[1].fecha_autorizacion === "2026-10-12" && corr[1].fecha_dispensa === null, "CORRIDAS: esa fecha no se usa como dispensa");

// --- 6. Estado en AUTORIZ DISPENSA ---
const base = { ...PRECIO, ...COMPRA };
const est = autoriz([
  fila({ ...base, [RETIRADA]: "pendiente de coordinar" }),
  fila({ ...base, [RETIRADA]: serial("2026-10-20") }),
  fila({ ...base, [RETIRADA]: "Retiró el afiliado" }),
  fila({ ...base, [RETIRADA]: "NO RETIRADO" }),
  fila({ ...base, [RETIRADA]: "Se dispensa en farmacia Inventada" }),
  fila({ ...base, [INFORMADO]: "podrá retirar en farmacia Del Sol" }),
  fila({ ...base, [DISP]: "NO se dispensa" }),
  fila({ ...base, [RETIRADA]: "para entregarse en farmacia Luna" }),
]).pedidos;
check(
  est.map((p) => p.estado).join(",") === "adjudicado,dispensado,dispensado,adjudicado,disponible,disponible,adjudicado,disponible",
  `ESTADO: retirada con texto no implica dispensado (obtuvo ${est.map((p) => p.estado).join(",")})`,
);
check(/Inventada/.test(est[4].lugar_entrega ?? "") && /Del Sol/.test(est[5].lugar_entrega ?? "") && /Luna/.test(est[7].lugar_entrega ?? ""), "ESTADO: el lugar de entrega sale de la frase");

// --- 7a. PRESUPUESTO 1 sin importe ---
const p1 = cierre([
  fila({ "PRESUPUESTO 1": "MIS VALIDACIONES", "PRESUPUESTO 2": "ROSFAR", MONTO2: 5000 }),
  fila({ "PRESUPUESTO 1": "MIS VALIDACIONES", MONTO: "NO COTIZA", "PRESUPUESTO 2": "ROSFAR", MONTO2: 5000 }),
  fila({ "PRESUPUESTO 1": "MIS VALIDACIONES", "PRESUPUESTO 2": "ROSFAR", MONTO2: 5000, OBSERVACIONES: "SE OTORGA A ROSFAR" }),
]);
const [s1, s2, s3] = p1.pedidos;
check(s1.cotizacion_adjudicada_indice === null && s1.monto_adjudicado === null && obs(s1).startsWith("A corregir: falta el importe de Mis Validaciones"), "P1: sin importe no se adjudica a la siguiente");
check(s2.cotizacion_adjudicada_indice === 1 && s2.monto_adjudicado === 5000, "P1: si dice que no cotiza sigue como antes");
check(s3.cotizacion_adjudicada_indice === 1 && avisosDe(p1, "adjudicacion_sin_importe") === 1, "P1: la frase que nombra a otra sigue mandando");

// --- 8. Compra no realizada ---
const anu = cierre([
  fila({ "PRESUPUESTO 1": "CERRADO SIN COMPRA", ...COMPRA, [DISP]: serial("2026-10-12") }),
  fila({ ...PRECIO, OBSERVACIONES: "No se realiza la compra por decisión inventada" }),
]);
check(anu.pedidos.every((p) => p.estado === "anulado" && p.fecha_dispensa === null && p.fecha_autorizacion === null && p.cotizacion_adjudicada_indice === null && p.monto_adjudicado === null), "ANULADO: sin adjudicada ni fechas de compra o dispensa");
check(anu.pedidos[0].motivo_anulacion === "CERRADO SIN COMPRA" && anu.pedidos[1].motivo_anulacion === "No se realiza la compra por decisión inventada", "ANULADO: el motivo es el texto de la planilla");
check(anu.pedidos[0].cotizaciones.length === 0, "ANULADO: 'cerrado sin compra' no es una droguería");

// --- Lote ---
const todos = [...aud.pedidos, ...cant.pedidos, ...multi.pedidos, ...muchas.pedidos, ...varios.pedidos, ...anu.pedidos, ...p1.pedidos, ...ausente.pedidos, ...otras.pedidos]
  .map((p, i) => ({ ...p, importacion_clave: `imp:items${i}xx` }));
check(validarLotePedidos(todos), "LOTE: los pedidos nuevos pasan la validación");
const uno = todos[0];
const it = uno.item;
check(!validarLotePedidos([{ ...uno, items_adicionales: Array.from({ length: 30 }, () => it) }]), "LOTE: más de 29 ítems adicionales se rechaza");
check(!validarLotePedidos([{ ...uno, items_adicionales: [{ ...it, extra: 1 }] }]), "LOTE: clave desconocida en ítem adicional");
check(!validarLotePedidos([{ ...uno, item: { ...it, cantidad_texto: "x".repeat(201) } }]), "LOTE: cantidad_texto largo");
check(!validarLotePedidos([{ ...uno, cobertura_auditoria: "x".repeat(41) }]), "LOTE: cobertura larga");
check(!validarLotePedidos([{ ...uno, motivo_anulacion: "motivo" }]), "LOTE: motivo sin anulado");
check(!validarLotePedidos([{ ...uno, estado: "anulado", cotizacion_adjudicada_indice: null }]), "LOTE: anulado sin motivo");

// --- Lector: porcentajes, comentarios y celdas combinadas (hoja al estilo SheetJS) ---
const celdas = {
  "!ref": "B2:F5",
  "!merges": [
    { s: { r: 2, c: 1 }, e: { r: 4, c: 1 } },
    { s: { r: 2, c: 2 }, e: { r: 3, c: 2 } },
    { s: { r: 2, c: 3 }, e: { r: 3, c: 3 } },
  ],
  B3: { t: "s", v: "Texto combinado", w: "Texto combinado" },
  C3: { t: "n", v: 46300, w: "10/5/26" },
  D3: { t: "n", v: 5000, w: "5000" },
  E3: { t: "n", v: 1, w: "100%", c: [{ a: "Persona", t: "uno" }, { a: "Persona", t: "dos" }] },
};
const leida = ajustarHojaExcel(celdas, [
  ["a", "b", "c", "d", ""],
  ["Texto combinado", 46300, 5000, 1, ""],
  ["", "", "", "", "dato"],
  ["", "", "", "", ""],
]);
check(leida.filas[1][3] === "100%", "LECTOR: un porcentaje se entrega como texto");
check(leida.filas[2][0] === "Texto combinado" && leida.filas[2][1] === 46300 && leida.filas[2][2] === "", "LECTOR: combina textos y fechas, nunca importes");
check(leida.filas[3][0] === "", "LECTOR: no crea filas nuevas en filas vacías");
check(leida.comentarios?.[1]?.[3] === "uno\ndos", "LECTOR: comentarios por fila y columna relativas al inicio de la hoja");

// Una fila combinada de punta a punta: la de abajo repite afiliado y droguería, no el importe.
const filaArriba = fila({ AFILIADO: "COMBINADA INVENTADA", "CUIT / CUIL": 27301112224, "PRESUPUESTO 1": "C&C MEDICAL", MONTO: 1000 });
const filaAbajo = fila({ AFILIADO: "", "CUIT / CUIL": "", DIAGNOSTICO: "", "Fecha Recep pedido": "", MEDICACION: "Otra Medicación Inventada" });
const combinadas = ["AFILIADO", "CUIT / CUIL", "Fecha Recep pedido", "PRESUPUESTO 1", "MONTO"].map((n) => ({ s: { r: 1, c: col(n) }, e: { r: 2, c: col(n) } }));
const ajustada = ajustarHojaExcel(
  { "!ref": "A1:S3", "!merges": combinadas, [`${String.fromCharCode(65 + col("Fecha Recep pedido"))}2`]: { t: "n", v: serial("2026-10-01"), w: "10/1/26" } },
  [ENC, filaArriba, filaAbajo],
);
const punta = armar({ nombre: "OK DISPENSA - CIERRE", filas: ajustada.filas, comentarios: ajustada.comentarios });
check(
  punta.pedidos.length === 2 && punta.pedidos[1].dni === punta.pedidos[0].dni && punta.pedidos[1].fecha_recepcion === "2026-10-01",
  `COMBINADA: la fila de abajo es del mismo afiliado y fecha (bloqueantes ${punta.resumen.bloqueantes})`,
);
check(
  punta.pedidos[1]?.monto_adjudicado === null && avisosDe(punta, "adjudicacion_sin_importe") === 1,
  "COMBINADA: el importe no se repite y la fila de abajo queda sin importe",
);

// --- Detalles vistos al cruzar con la planilla: unidades de medida, celda vacía y pagos ---
const dosis = cierre([fila({ CANTIDAD: "EN COMENTARIO", ...PRECIO })], { 1: { [col("MEDICACION")]: comentario("30 mg Droga Uno\n28 comp Droga Dos\n3 Droga Tres 30 mg") } }).pedidos[0];
check(items(dosis).map((i) => i.cantidad).join() === "1,1,3", "COMENTARIO: '30 mg' y '28 comp' al principio de la línea no son cantidad de envases");
const sinCantidad = cierre([fila({ ...PRECIO }), fila({ CANTIDAD: 1, ...PRECIO })]).pedidos;
check(sinCantidad[0].item.cantidad_texto === "Sin cantidad en el Excel" && sinCantidad[1].item.cantidad_texto === null, "CANTIDAD: la celda vacía no se muestra como 1");
const ENC_RICH = ["AFILIADO", "CUIT / CUIL", "DIAGNOSTICO", "MEDICAMENTO/INSUMO", "FECHA MAIL PEDIDO", "VALOR REFERENCIAL 1", "MONTO", "FECHA DE ENVIO", "AUTORIZA PRESUPUESTO"];
const rich = armar({ nombre: "RICHARDET", filas: [ENC_RICH, ...["PAGA PERSONA INVENTADA 11/12", "NO SE PAGA TODAVIA", "SE AGUARDA ENVIO"].map((t, i) => ["RICH INVENTADO", 35000001 + i, "Diag", "Medicación Rich", serial("2026-12-01"), "ALBION", 1000, serial("2026-12-11"), t])] }).pedidos;
check(rich.map((p) => p.estado).join() === "adjudicado,en_autorizacion,en_autorizacion" && rich[0].fecha_autorizacion === "2026-12-11", "RICHARDET: 'PAGA …' es compra hecha; 'no se paga' y 'se aguarda' no");

// --- Observaciones de la revisión: negaciones, frase dudosa, medidas y comentario en CANTIDAD ---
const NEGADAS = ["AUN NO HA SIDO RETIRADA", "PENDIENTE DE RETIRADA", "NO FUE AUN RETIRADA", "TODAVIA NO SE LO HA RETIRADO", "AUN NO HA SIDO ENTREGADO", "FALTA SER ENTREGADA"];
const negadas = autoriz(NEGADAS.map((t) => fila({ ...PRECIO, ...COMPRA, [RETIRADA]: t }))).pedidos;
check(negadas.every((p) => p.estado !== "dispensado"), `ESTADO: una negación con palabras en el medio no es entrega: ${negadas.map((p) => p.estado).join()}`);
const cumplidas = autoriz(["RETIRADA 12/10", "ENTREGADO 12/10", "Informado, no contesta - entregado 12/10"].map((t) => fila({ ...PRECIO, ...COMPRA, [RETIRADA]: t }))).pedidos;
check(cumplidas.every((p) => p.estado === "dispensado"), `ESTADO: lo cumplido sigue siendo entrega: ${cumplidas.map((p) => p.estado).join()}`);
const dudosa = cierre([fila({ "PRESUPUESTO 1": "MIS VALIDACIONES", "PRESUPUESTO 2": "ROSFAR", MONTO2: 900, ...COMPRA, OBSERVACIONES: "Se otorga por mejor precio" })]);
check(dudosa.pedidos[0].cotizacion_adjudicada_indice === null && avisosDe(dudosa, "adjudicacion_sin_importe") === 1, "GANADORA: PRESUPUESTO 1 sin importe y frase que no nombra a nadie no adjudica al segundo");
const medidas = cierre([fila({ CANTIDAD: "EN COMENTARIO", ...PRECIO })], { 1: { [col("MEDICACION")]: comentario("500 miligramos Droga Uno\n24 hs Droga Dos\n6 meses Droga Tres\n2 Glucosa Inventada") } }).pedidos[0];
check(items(medidas).map((i) => i.cantidad).join() === "1,1,1,2", "COMENTARIO: medidas y plazos al principio de la línea no son envases");
const enCantidad = cierre([fila({ CANTIDAD: "EN COMENTARIO", ...PRECIO })], { 1: { [col("CANTIDAD")]: comentario("Droga Uno x 30\nDroga Dos x 60") } });
check(items(enCantidad.pedidos[0]).length === 2 && avisosDe(enCantidad, "detalle_ausente") === 0, "COMENTARIO: el detalle puesto en CANTIDAD también se lee");

// --- La clave de importación no cambia por leer la compra de la columna corrida ---
const sinFechas = cierre([fila({ "CUIT / CUIL": 34000009, "Fecha Recep pedido": "", MEDICACION: "Droga Estable", [DISP]: serial("2026-10-12"), ...PRECIO })]).pedidos[0];
check(
  sinFechas.fecha_autorizacion === "2026-10-12" && sinFechas.importacion_clave === hashClaveImportacion("ok_cierre", "34000009", "sin-fecha", "Droga Estable", 1),
  "CLAVE: la fecha tomada de 'dispensa informada' no cambia la importacion_clave",
);

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
