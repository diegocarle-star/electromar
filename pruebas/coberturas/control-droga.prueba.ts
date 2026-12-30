// Pruebas del control de la droga del pedido contra el formulario autorizado
// (src/lib/coberturas/control-droga.ts y control-droga-textos.ts). La REGLA de
// coincidencia vive en la base: acá se prueba la tabla compartida de pares de textos
// (la misma que recorre pruebas/permisos/probar.mjs contra la función de la base),
// lo que viaja y vuelve de la RPC, los textos y la bandeja. Sin base ni red.
// Todos los datos son inventados.
import casosJson from "./control-droga-casos.json";
import { parsearRespuestaBandeja, validarFiltrosBandeja, argumentosRpcBandeja, FILTROS_INICIALES_BANDEJA } from "./bandeja-pedidos";
import {
  argumentosRpcControl,
  controlGuardado,
  ESTADOS_CONTROL,
  ESTADOS_SIN_AUTORIZAR,
  estaAutorizadaHoy,
  estaSinAutorizar,
  hayQueControlar,
  parsearControl,
  resumirControl,
  SIN_CONTROL,
  validarConsultaControl,
  type ControlItem,
} from "./control-droga";
import {
  detalleControl,
  NOMBRE_ESTADO_CONTROL,
  resumenSinAutorizar,
  SIGNO_ESTADO_CONTROL,
  textoExcelControl,
  TEXTOS_CONTROL,
  TONO_ESTADO_CONTROL,
} from "./control-droga-textos";
import { filasPedidosParaExcel } from "./pedidos-vista";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- la tabla compartida con la base ---
const casos = casosJson.casos as { id: string; grupo: string; texto: string; nombre: string; presentacion: string; esperado: string; nota?: string }[];
check(casos.length >= 200 && new Set(casos.map((c) => c.id)).size === casos.length, "la tabla tiene al menos 200 casos con ids distintos");
check(casos.every((c) => ["autorizada", "otra_presentacion", "a_revisar", "no_esta"].includes(c.esperado)), "cada caso espera autorizada, otra_presentacion, a_revisar o no_esta");
for (const e of ["autorizada", "otra_presentacion", "a_revisar", "no_esta"]) {
  check(casos.filter((c) => c.esperado === e).length >= 20, `hay al menos 20 casos que esperan ${e}`);
}
check(new Set(casos.map((c) => c.grupo)).size >= 8, "la tabla cubre escritura, parecidos, combinaciones, dosis sin unidad, unidades, dos drogas, paréntesis, sales, formas, insulinas e insumos");
const buscar = (texto: string, nombre: string) => casos.find((c) => c.texto === texto && c.nombre === nombre);
for (const [texto, nombre] of [
  ["Insulina", "Insulina glargina"],
  ["Insulina glargina", "Insulina"],
  ["Metformina", "Metformina + Glimepirida"],
  ["Metformina + Glimepirida", "Metformina"],
  ["Metformina 850 mg + Glimepirida 2 mg", "Metformina"],
  ["Tenofovir", "Tenofovir + Emtricitabina"],
  ["Cozaar 50 mg", "Losartan"],
] as const) {
  check(buscar(texto, nombre)?.esperado === "no_esta", `la tabla pide que «${texto}» no sea «${nombre}»`);
}
for (const [texto, nombre] of [
  ["Metformina (Glucophage)", "Metformina"],
  ["Insulina (glargina)", "Insulina"],
  ["Glucophage (metformina) 850", "Metformina"],
  ["Enalapril 10 mg, Amlodipina 10 mg", "Enalapril"],
  ["Metformina 850 NO AUTORIZAR", "Metformina"],
  ["Insulina glargina Lantus", "Insulina glargina"],
  ["Amoxicilina 500 mg jarabe", "Amoxicilina"],
] as const) {
  check(buscar(texto, nombre)?.esperado === "a_revisar", `la tabla pide que «${texto}» contra «${nombre}» sea a_revisar`);
}
check(
  casos.filter((c) => c.esperado === "otra_presentacion").every((c) => /\d/.test(c.texto) && /\d/.test(c.presentacion + c.nombre)),
  "otra presentación solo se espera cuando las dos partes dicen una concentración",
);
check(casos.filter((c) => c.texto.trim() === "").every((c) => c.esperado === "no_esta"), "un texto vacío nunca está autorizado");

// --- estados ---
check(ESTADOS_CONTROL.length === 7 && new Set(ESTADOS_CONTROL).size === 7, "siete estados de control");
check(
  ESTADOS_SIN_AUTORIZAR.join(",") === "a_revisar,vencido,no_esta,sin_formulario,formulario_anterior" &&
    !estaSinAutorizar("autorizada") && !estaSinAutorizar("otra_presentacion") && estaSinAutorizar("a_revisar") && !estaSinAutorizar(null),
  "sin autorizar son cinco (incluye a_revisar); la otra presentación es solo un aviso",
);
check(ESTADOS_CONTROL.every((e) => NOMBRE_ESTADO_CONTROL[e] && SIGNO_ESTADO_CONTROL[e] && TONO_ESTADO_CONTROL[e]), "cada estado tiene nombre, signo y tono");
check(new Set(ESTADOS_CONTROL.map((e) => NOMBRE_ESTADO_CONTROL[e])).size === 7, "los nombres de estado no se repiten (se distinguen sin el color)");
check(
  ESTADOS_CONTROL.filter((e) => TONO_ESTADO_CONTROL[e] === "atencion").join(",") === ESTADOS_SIN_AUTORIZAR.join(","),
  "el tono de atención es exactamente el de los sin autorizar",
);

// --- lo que viaja a la RPC ---
const consultaOk = { afiliadoId: 5, items: [{ drogaId: null, descripcion: "Losartan 50 mg" }, { drogaId: 7, descripcion: "" }] };
check(validarConsultaControl(consultaOk)?.items.length === 2, "consulta válida");
check(validarConsultaControl({ afiliadoId: 5, items: [] })?.items.length === 0, "sin ítems es válido");
for (const [desc, crudo] of [
  ["null", null],
  ["afiliado 0", { afiliadoId: 0, items: [] }],
  ["afiliado texto", { afiliadoId: "5", items: [] }],
  ["afiliado decimal", { afiliadoId: 1.5, items: [] }],
  ["sin items", { afiliadoId: 5 }],
  ["items no arreglo", { afiliadoId: 5, items: {} }],
  ["clave de más", { ...consultaOk, extra: 1 }],
  ["ítem con clave de más", { afiliadoId: 5, items: [{ drogaId: null, descripcion: "x", estado: "autorizada" }] }],
  ["droga 0", { afiliadoId: 5, items: [{ drogaId: 0, descripcion: "x" }] }],
  ["droga texto", { afiliadoId: 5, items: [{ drogaId: "1", descripcion: "x" }] }],
  ["descripción número", { afiliadoId: 5, items: [{ drogaId: null, descripcion: 3 }] }],
  ["descripción larga", { afiliadoId: 5, items: [{ drogaId: null, descripcion: "x".repeat(201) }] }],
  ["carácter nulo", { afiliadoId: 5, items: [{ drogaId: null, descripcion: "a\u0000b" }] }],
  ["51 ítems", { afiliadoId: 5, items: Array.from({ length: 51 }, () => ({ drogaId: null, descripcion: "x" })) }],
] as const) {
  check(validarConsultaControl(crudo) === null, `consulta inválida: ${desc}`);
}
check(validarConsultaControl({ afiliadoId: 5, items: [{ drogaId: null, descripcion: "x".repeat(200) }] }) !== null, "200 caracteres alcanzan");
const args = argumentosRpcControl(validarConsultaControl(consultaOk)!);
check(args.p_afiliado_id === 5 && args.p_items.length === 2 && args.p_items[1].droga_id === 7 && Object.keys(args.p_items[0]).join() === "droga_id,descripcion", "argumentos de la RPC con los nombres de la base");
check(hayQueControlar({ drogaId: null, descripcion: "  " }) === false && hayQueControlar({ drogaId: 3, descripcion: "" }) && hayQueControlar({ drogaId: null, descripcion: "a" }), "un ítem vacío todavía no se controla");

// --- lo que vuelve de la RPC ---
const crudo = [
  { estado: "autorizada", motivo: null, solicitud_id: 1, medicamento_id: 2, en_pendiente: false, autorizado: { nombre_generico: "Losartan", presentacion: "50 mg" }, vence: "2027-06-15" },
  { estado: "no_esta", motivo: null, solicitud_id: 1, medicamento_id: null, en_pendiente: true, autorizado: null, vence: "2027-06-15" },
  { estado: "a_revisar", motivo: "droga_y_texto", solicitud_id: 1, medicamento_id: 2, en_pendiente: false, autorizado: { nombre_generico: "Losartan", presentacion: "50 mg" }, vence: "2027-06-15" },
  { estado: null },
];
const leido = parsearControl(crudo, 4);
check(leido !== null && leido[0].estado === "autorizada" && leido[0].autorizado?.nombreGenerico === "Losartan" && leido[1].enPendiente === true && leido[2].estado === "a_revisar" && leido[2].motivo === "droga_y_texto" && leido[3].estado === null,
  "lee la respuesta de la base (incluyendo a_revisar y motivo)");
check(parsearControl(crudo, 3) === null && parsearControl(null, 0) === null && parsearControl({}, 0) === null && parsearControl([1], 1) === null, "una respuesta con otra forma o largo se rechaza");
check(parsearControl([{ estado: "inventado" }], 1) === null, "un estado desconocido se rechaza");
check(parsearControl([], 0)?.length === 0, "sin ítems da una lista vacía");
const r = resumirControl(leido!);
check(r.sinAutorizar === 2 && r.controlados === 3, "resumen: 2 de 3 controlados sin autorizar (a_revisar cuenta, el vacío no)");

// --- textos ---
const sinAuth = (sin: number, controlados: number) => resumenSinAutorizar({ sinAutorizar: sin, controlados });
check(sinAuth(0, 3) === null, "sin ítems sin autorizar no hay resumen");
check(sinAuth(2, 3) === "2 de 3 medicamentos no están autorizados. Podés crear el pedido igual.", "resumen en plural");
check(sinAuth(1, 3) === "1 de 3 medicamentos no está autorizado. Podés crear el pedido igual.", "resumen con uno");
check(sinAuth(1, 1) === "El medicamento no está autorizado. Podés crear el pedido igual.", "resumen con un solo ítem");
check(/Podés crear el pedido igual/.test(sinAuth(3, 3) ?? ""), "el resumen nunca bloquea");
const ctl = (estado: ControlItem["estado"], extra: Partial<ControlItem> = {}): ControlItem => ({ ...SIN_CONTROL, estado, ...extra });
check(detalleControl(SIN_CONTROL) === null, "sin estado no hay detalle");
check(/venció el 15\/06\/2027/.test(detalleControl(ctl("vencido", { vence: "2027-06-15" })) ?? ""), "formulario vencido dice cuándo venció");
check(/Losartan 50 mg x 30/.test(detalleControl(ctl("otra_presentacion", { autorizado: { nombreGenerico: "Losartan", presentacion: "50 mg x 30" } })) ?? ""), "otra presentación dice cuál se autorizó");
check(/espera al médico/.test(detalleControl(ctl("no_esta", { enPendiente: true })) ?? "") && !/espera al médico/.test(detalleControl(ctl("no_esta")) ?? ""), "avisa si está en un formulario que espera al médico");
check(!/espera al médico/.test(detalleControl(ctl("autorizada", { enPendiente: true })) ?? ""), "si ya está autorizada no habla del pendiente");
check(/no se sabe qué droga/.test(detalleControl(ctl("formulario_anterior")) ?? ""), "el formulario anterior al circuito se dice distinto");
check(/Revisalo: puede no ser lo mismo que autorizó el médico \(Losartan 50 mg\)/.test(detalleControl(ctl("a_revisar", { autorizado: { nombreGenerico: "Losartan", presentacion: "50 mg" } })) ?? ""), "a_revisar muestra qué autorizó el médico");
check(/La droga elegida y lo escrito no coinciden/.test(detalleControl(ctl("a_revisar", { motivo: "droga_y_texto", autorizado: { nombreGenerico: "Losartan", presentacion: "50 mg" } })) ?? ""), "a_revisar con motivo droga_y_texto explica la contradicción");
check(ESTADOS_CONTROL.every((e) => (detalleControl(ctl(e)) ?? "").length > 10), "cada estado tiene su explicación");

// --- lo guardado y "hoy está autorizada" ---
const guardado = controlGuardado({ control_estado: "no_esta", control_en_pendiente: false }, null, "2027-06-15");
const guardadoRevisar = controlGuardado({ control_estado: "a_revisar", control_motivo: "droga_y_texto", control_en_pendiente: false }, { nombreGenerico: "Losartan", presentacion: "50 mg" }, "2027-06-15");
check(guardado.estado === "no_esta" && guardado.vence === "2027-06-15" && guardadoRevisar.estado === "a_revisar" && guardadoRevisar.motivo === "droga_y_texto", "lo guardado se lee de las columnas del ítem (con motivo)");
check(controlGuardado({ control_estado: null, control_en_pendiente: null }, null, null).estado === null && controlGuardado({ control_estado: "raro", control_en_pendiente: null }, null, null).estado === null,
  "un ítem sin control (importado o anterior) no muestra nada");
check(estaAutorizadaHoy(guardado, ctl("autorizada")) && !estaAutorizadaHoy(ctl("autorizada"), ctl("autorizada")) && !estaAutorizadaHoy(SIN_CONTROL, ctl("autorizada")) && !estaAutorizadaHoy(guardado, ctl("no_esta")),
  "'Hoy está autorizada' solo si lo guardado no lo era, tenía control y hoy sí");
check(estaAutorizadaHoy(ctl("otra_presentacion"), ctl("autorizada")), "una otra presentación guardada que hoy coincide también se avisa");

// --- bandeja ---
const bien = { texto: "", estado: "", circuito: "", surEstado: "" };
check(validarFiltrosBandeja({ ...bien, sinAutorizar: true })?.sinAutorizar === true, "el filtro con medicación sin autorizar se acepta");
check(validarFiltrosBandeja({ ...bien, sinAutorizar: false })?.sinAutorizar === undefined && validarFiltrosBandeja(bien)?.sinAutorizar === undefined, "falso o ausente no filtra");
check(validarFiltrosBandeja({ ...bien, sinAutorizar: "si" }) === null && validarFiltrosBandeja({ ...bien, sinAutorizar: 1 }) === null, "el filtro tiene que ser verdadero o falso");
check(validarFiltrosBandeja({ ...bien, extra: true }) === null, "sigue rechazando claves de más");
check("p_sin_autorizar" in argumentosRpcBandeja({ ...FILTROS_INICIALES_BANDEJA, sinAutorizar: true }, 50, 0, true) && !("p_sin_autorizar" in argumentosRpcBandeja(FILTROS_INICIALES_BANDEJA, 50, 0, true)),
  "el argumento viaja solo si el filtro está activo");
const fila = (extra: Record<string, unknown> = {}) => ({
  id: 7, numero: 1007, afiliado_id: 3, afiliado_nombre: "Pérez Inventado, Juan", afiliado_dni: "30111222", es_confidencial: false,
  circuito: "estandar", estado: "recibida", fecha_recepcion: "2026-12-01", fecha_autorizacion: null, fecha_dispensa: null,
  precio_guia: null, drogueria_adjudicada: null, monto_adjudicado: null, cantidad_cotizaciones: 0, sur_estado: "no_aplica", total_sur: 0,
  cantidad_items: 3, primer_item: { descripcion: "Losartan", cantidad: 1 }, lugar_entrega: null, observaciones: null, importado: false, ...extra,
});
const resp = parsearRespuestaBandeja({ total: 3, filas: [fila({ items_controlados: 3, items_sin_autorizar: 2 }), fila({ id: 8 }), fila({ id: 9, items_controlados: 2, items_sin_autorizar: 0 })] });
check(resp !== null && resp.filas[0].itemsSinAutorizar === 2 && resp.filas[0].itemsControlados === 3 && resp.filas[1].itemsControlados === 0, "la fila trae los ítems controlados y sin autorizar (0 si la base no los manda)");
const excel = filasPedidosParaExcel(resp!.filas);
const col = TEXTOS_CONTROL.columnaControl;
check(excel[0][col] === "2 de 3 sin autorizar" && excel[1][col] === "" && excel[2][col] === "Todo autorizado", "Excel: la columna dice 2 de 3, vacío si no hay control o todo autorizado");
check(textoExcelControl(undefined, undefined) === "" && textoExcelControl(0, 0) === "", "Excel: sin dato no inventa");
check(!JSON.stringify(excel).includes("Pérez") || excel[0].Afiliado === "Pérez Inventado, Juan", "el Excel sigue con el nombre visible de siempre");

console.log(fallas === 0 ? `\n${ok} pruebas OK, 0 fallas` : `\n${ok} OK, ${fallas} FALLAS`);
process.exit(fallas ? 1 : 0);
