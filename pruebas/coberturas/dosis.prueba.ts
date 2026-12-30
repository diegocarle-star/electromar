// Pruebas puras del control de dosis y cobertura en días (Coberturas especiales).
// Cubre src/lib/coberturas/dosis.ts, las validaciones de formularios con dosis
// obligatoria, la consulta/respuesta de control de medicación con cobertura y
// validarNuevoPedido con envase y concentración. Sin base ni red. Todo inventado.
import {
  argumentosRpcControl,
  controlGuardado,
  parsearControl,
  validarConsultaControl,
} from "./control-droga";
import {
  detalleCobertura,
  ESTADOS_COBERTURA,
  NOMBRE_ESTADO_COBERTURA,
  nombreCobertura,
  parsearDecimalDosis,
  rendimientoEnvase,
  SIGNO_ESTADO_COBERTURA,
  textoEnvase,
  textoPedidoEnCurso,
  TONO_ESTADO_COBERTURA,
  totalEnUnidadDosis,
  type CoberturaItem,
} from "./dosis";
import { erroresDeMedicamento } from "./formularios/ficha";
import { validarMedicamento } from "./formularios/validar";
import { TEXTOS_PEDIDOS } from "./pedidos-textos";
import { validarNuevoPedido } from "./pedidos-validar";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- parseo decimal ---
check(parsearDecimalDosis("2") === 2 && parsearDecimalDosis("1,5") === 1.5 && parsearDecimalDosis("0.25") === 0.25, "parsea enteros y decimales con coma o punto");
check(parsearDecimalDosis("") === null && parsearDecimalDosis(null) === null && parsearDecimalDosis(undefined) === null, "vacío o nulo da null");
check(parsearDecimalDosis("0") === "invalido" && parsearDecimalDosis("-2") === "invalido" && parsearDecimalDosis("abc") === "invalido" && parsearDecimalDosis("100001") === "invalido", "valores inválidos o fuera de rango se rechazan");

// --- conversión de unidades y rendimiento ---
check(totalEnUnidadDosis(1, 120, "ml", null, null, "ml") === 120, "jarabe directo en ml");
check(totalEnUnidadDosis(2, 3, "ml", 100, "ui_ml", "ui") === 600, "insulina: ml × UI/ml -> UI");
check(totalEnUnidadDosis(1, 30, "comprimidos", 50, "mg", "mg") === 1500, "comprimidos × mg -> mg");
check(totalEnUnidadDosis(1, 50, "comprimidos", 0.1, "mg", "mcg") === 5000, "comprimidos mg -> mcg");
check(totalEnUnidadDosis(1, 30, "comprimidos", null, null, "ml") === null, "unidades incompatibles dan null");

const rJarabe = rendimientoEnvase({ dosisCantidad: 2, dosisUnidad: "ml", envaseCantidad: 120, envaseUnidad: "ml" });
check(rJarabe?.dias === 60 && /60 días/.test(rJarabe.texto) && /2 meses/.test(rJarabe.texto), "rendimiento jarabe 120 ml a 2 ml/día = 60 días (2 meses)");
const rIns = rendimientoEnvase({ dosisCantidad: 20, dosisUnidad: "ui", envaseCantidad: 3, envaseUnidad: "ml", concentracionValor: 100, concentracionUnidad: "ui_ml" });
check(rIns?.dias === 15 && /15 días/.test(rIns.texto), "rendimiento insulina 3 ml (100 UI/ml) a 20 UI/día = 15 días");
const rDem = rendimientoEnvase({ aDemanda: true });
check(rDem?.dias === null && /a demanda/i.test(rDem?.texto ?? ""), "rendimiento a demanda");
check(textoEnvase(3, "ml", 100, "ui_ml") === "3 ml (100 UI/ml)", "formato legible de envase con concentración");

// --- estados y textos de cobertura ---
check(ESTADOS_COBERTURA.length === 6 && ESTADOS_COBERTURA.every((e) => NOMBRE_ESTADO_COBERTURA[e] && TONO_ESTADO_COBERTURA[e] && SIGNO_ESTADO_COBERTURA[e]), "todos los estados de cobertura tienen nombre, tono y signo");
const cobAnt: CoberturaItem = {
  estado: "pedido_anticipado",
  dias: 60,
  hasta: "2027-02-14",
  excesoReceta: false,
  anterior: { pedidoId: 10, numero: 1010, fechaDispensa: "2026-11-15", dias: 60, hasta: "2027-01-14", diasRestantes: 29 },
  enCurso: { pedidoId: 12, numero: 1012, fechaRecepcion: "2026-12-10" },
};
const detAnt = detalleCobertura(cobAnt);
check(/15\/11\/2026/.test(detAnt) && /14\/01\/2027/.test(detAnt) && /29 días/.test(detAnt) && /#1012/.test(detAnt), "detalle de pedido anticipado muestra entrega, cobertura hasta, días restantes y pedido en curso");
check(/supera 1 mes|encima de 1 mes/i.test(detalleCobertura({ estado: "exceso_receta", dias: 90, hasta: "2027-03-16", excesoReceta: true, anterior: null, enCurso: null })), "detalle de exceso explica que supera 1 mes");
const detGuardadoExc = detalleCobertura({ estado: "exceso_receta", dias: 90, hasta: null, excesoReceta: true, anterior: null, enCurso: null }, { guardado: true });
check(!/Podés crear/i.test(detGuardadoExc) && /por encima de 1 mes/i.test(detGuardadoExc), "detalle guardado de exceso no usa texto imperativo de creación");
const detGuardadoSin = detalleCobertura({ estado: "sin_datos_dosis", dias: null, hasta: null, excesoReceta: false, anterior: null, enCurso: null }, { guardado: true });
check(!/Completá/i.test(detGuardadoSin) && /sin datos suficientes/i.test(detGuardadoSin), "detalle guardado sin datos usa texto en pasado");

// --- validación de formularios con dosis obligatoria ---
const baseForm = { nombreGenerico: "Amoxicilina", presentacion: "Jarabe 120 ml", dosisDiaria: "2 ml/día", cambioDosis: false, posologia: "2 ml cada 24 hs" };
check(validarMedicamento(baseForm).ok === true, "compatibilidad: sin exigirDosisNumerica sigue aceptando formularios solo de texto");
const errSinDosis = validarMedicamento(baseForm, { exigirDosisNumerica: true });
check(!errSinDosis.ok && errSinDosis.codigo === "dosis_valor_invalido", "con exigirDosisNumerica exige dosis numérica o a demanda");
check(validarMedicamento({ ...baseForm, aDemanda: true }, { exigirDosisNumerica: true }).ok === true, "a demanda pasa sin dosis numérica ni envase");
const okJar = validarMedicamento({ ...baseForm, dosisCantidad: "2", dosisUnidad: "ml", envaseCantidad: "120", envaseUnidad: "ml" }, { exigirDosisNumerica: true });
check(okJar.ok && okJar.datos.dosis_cantidad === 2 && okJar.datos.envase_cantidad === 120, "formulario completo con dosis y envase pasa y normaliza");
const errSinEnv = validarMedicamento({ ...baseForm, dosisCantidad: "2", dosisUnidad: "ml" }, { exigirDosisNumerica: true });
check(!errSinEnv.ok && errSinEnv.codigo === "envase_valor_invalido", "con exigirDosisNumerica exige contenido por envase");
const errMed = erroresDeMedicamento(baseForm, { exigirDosisNumerica: true });
check(Boolean(errMed.dosisCantidad) && Boolean(errMed.envaseCantidad), "erroresDeMedicamento marca dosisCantidad y envaseCantidad faltantes");

// --- control de medicación + cobertura ---
const cVal = validarConsultaControl({
  afiliadoId: 5,
  items: [{ drogaId: null, descripcion: "Jarabe", cantidad: 1, envaseCantidad: 120, envaseUnidad: "ml" }],
});
check(cVal !== null && cVal.items[0].envaseCantidad === 120 && cVal.items[0].envaseUnidad === "ml", "validarConsultaControl acepta cantidad y envase");
check(validarConsultaControl({ afiliadoId: 5, items: [{ drogaId: null, descripcion: "Jarabe", envaseCantidad: 120 }] }) === null, "validarConsultaControl rechaza envase sin unidad");
const rpcArgs = argumentosRpcControl(cVal!);
check(rpcArgs.p_items[0].envase_cantidad === 120 && rpcArgs.p_items[0].envase_unidad === "ml", "argumentosRpcControl envía envase_cantidad y envase_unidad");
const parsed = parsearControl(
  [{
    estado: "autorizada",
    motivo: null,
    solicitud_id: 1,
    medicamento_id: 2,
    en_pendiente: false,
    autorizado: { nombre_generico: "Jarabe", presentacion: "120 ml", dosis_cantidad: 2, dosis_unidad: "ml", envase_cantidad: 120, envase_unidad: "ml" },
    vence: "2027-06-15",
    cobertura: { estado: "ok", dias: 60, hasta: "2027-02-14", exceso_receta: false, anterior: null, en_curso: null },
  }],
  1,
);
check(parsed !== null && parsed[0].cobertura?.estado === "ok" && parsed[0].cobertura?.dias === 60 && parsed[0].autorizado?.envaseCantidad === 120, "parsearControl lee cobertura y envase autorizado");
const gCob = controlGuardado({ control_estado: "autorizada", control_en_pendiente: false, cobertura_estado: "pedido_anticipado", cobertura_dias: 60, cobertura_pedido_anterior_id: 9, cobertura_hasta_anterior: "2027-01-14" }, null, "2027-06-15");
check(gCob.cobertura?.estado === "pedido_anticipado" && gCob.cobertura?.dias === 60 && gCob.cobertura?.anterior?.pedidoId === 9, "controlGuardado lee cobertura persistida en cob_pedido_items");

// --- validarNuevoPedido con envase ---
const ped = validarNuevoPedido(
  {
    afiliadoId: 1,
    circuito: "estandar",
    items: [{ descripcion: "Jarabe X", cantidad: "1", envaseCantidad: "120", envaseUnidad: "ml" }],
  },
  "2026-12-16",
);
check(ped.ok && ped.datos.items[0].envase_cantidad === 120 && ped.datos.items[0].envase_unidad === "ml", "validarNuevoPedido incluye envase_cantidad y envase_unidad");
const pedMal = validarNuevoPedido(
  {
    afiliadoId: 1,
    circuito: "estandar",
    items: [{ descripcion: "Jarabe X", cantidad: "1", envaseCantidad: "120", envaseUnidad: "" }],
  },
  "2026-12-16",
);
check(!pedMal.ok && /envase/i.test(pedMal.error), "validarNuevoPedido rechaza envaseCantidad sin unidad con mensaje claro");
const pedUnidSola = validarNuevoPedido(
  {
    afiliadoId: 1,
    circuito: "estandar",
    items: [{ descripcion: "Jarabe X", cantidad: "1", envaseCantidad: "", envaseUnidad: "ml" }],
  },
  "2026-12-16",
);
check(!pedUnidSola.ok && /envase/i.test(pedUnidSola.error), "validarNuevoPedido rechaza envaseUnidad sola sin cantidad");
const pedConcMal = validarNuevoPedido(
  {
    afiliadoId: 1,
    circuito: "estandar",
    items: [{ descripcion: "Losartan", cantidad: "1", envaseCantidad: "30", envaseUnidad: "comprimidos", concentracionValor: "", concentracionUnidad: "mg" }],
  },
  "2026-12-16",
);
check(!pedConcMal.ok && /concentración/i.test(pedConcMal.error), "validarNuevoPedido rechaza unidad de concentración sin valor con mensaje claro");

// --- 17/12: "Cubre N días", sin entregas previas, otra presentación sin mg y pedido en curso ---
const cobOk: CoberturaItem = { estado: "ok", dias: 30, hasta: "2027-01-20", excesoReceta: false, anterior: null, enCurso: null };
check(nombreCobertura(cobOk) === "Cubre 30 días", "el estado ok dice 'Cubre 30 días' y no 'Dosis y cobertura OK'");
check(nombreCobertura({ ...cobOk, dias: 1 }) === "Cubre 1 día", "el estado ok con un día va en singular");
check(nombreCobertura({ ...cobOk, estado: "exceso_receta", dias: 90 }) === NOMBRE_ESTADO_COBERTURA.exceso_receta, "los demás estados siguen con su nombre");
check(!/Dosis y cobertura OK/.test(NOMBRE_ESTADO_COBERTURA.ok), "el nombre general del estado ok ya no dice 'Dosis y cobertura OK'");
check(/Sin entregas previas registradas\./.test(detalleCobertura(cobOk)), "ok sin entrega anterior agrega 'Sin entregas previas registradas.'");
const cobOkConAnterior: CoberturaItem = { ...cobOk, anterior: { pedidoId: 9, numero: 1009, fechaDispensa: "2026-11-01", dias: 30, hasta: "2026-12-01", diasRestantes: 0 } };
check(!/Sin entregas previas/.test(detalleCobertura(cobOkConAnterior)) && /corresponde renovar/.test(detalleCobertura(cobOkConAnterior)), "ok con entrega anterior no dice 'sin entregas previas'");
check(!/Sin entregas previas/.test(detalleCobertura({ ...cobOk, estado: "exceso_receta", dias: 90, excesoReceta: true })), "solo el estado ok habla de entregas previas");
const sinDatos: CoberturaItem = { estado: "sin_datos_dosis", dias: null, hasta: null, excesoReceta: false, anterior: null, enCurso: null };
check(
  detalleCobertura(sinDatos, { otraPresentacion: true }) === "La presentación no es la misma que la autorizada: sin los mg de las dos no se pueden calcular los días.",
  "otra presentación sin los mg de las dos: explica por qué no se calculan los días",
);
check(!/La presentación no es la misma/.test(detalleCobertura(sinDatos)), "sin otra presentación, sin datos de dosis sigue pidiendo el contenido del envase");
check(/#1012/.test(detalleCobertura({ ...sinDatos, enCurso: { pedidoId: 12, numero: 1012, fechaRecepcion: "2026-12-10" } }, { otraPresentacion: true })), "el pedido en curso sigue en el detalle de la cobertura");
check(textoPedidoEnCurso({ pedidoId: 12, numero: 1012, fechaRecepcion: "2026-12-10" }) === "Ya tiene un pedido en curso (#1012 del 10/12/2026).", "texto del pedido en curso");
check(TEXTOS_PEDIDOS.campoCantidad === "Cantidad de envases", "el campo del pedido nuevo se llama 'Cantidad de envases'");

// --- 17/12: pedido en curso por ítem (a_revisar, no está, vencido, sin formulario) y compatibilidad con el front publicado ---
const itemConEnCurso = (estado: string, extra: Record<string, unknown> = {}) => ({
  estado, motivo: null, solicitud_id: 1, medicamento_id: null, en_pendiente: false, autorizado: null, vence: null, cobertura: null,
  en_curso: { pedido_id: 12, numero: 1012, fecha_recepcion: "2026-12-10" }, ...extra,
});
for (const estado of ["a_revisar", "no_esta", "vencido", "sin_formulario", "formulario_anterior"]) {
  const l = parsearControl([itemConEnCurso(estado)], 1);
  check(l !== null && l[0].estado === estado && l[0].enCurso?.numero === 1012 && l[0].enCurso?.pedidoId === 12 && l[0].enCurso?.fechaRecepcion === "2026-12-10", `parsearControl lee el pedido en curso del ítem en estado ${estado}`);
}
const sinClave = parsearControl([{ estado: "no_esta", motivo: null, solicitud_id: 1, medicamento_id: null, en_pendiente: false, autorizado: null, vence: null }], 1);
check(sinClave !== null && !sinClave[0].enCurso, "una respuesta vieja, sin la clave en_curso, sigue leyéndose");
check(parsearControl([itemConEnCurso("no_esta", { en_curso: { pedido_id: "x" } })], 1)?.[0].enCurso === null, "un en_curso con otra forma se ignora y no rompe la lectura");
check(parsearControl([itemConEnCurso("no_esta", { en_curso: null })], 1)?.[0].enCurso === null, "en_curso nulo es que no hay pedido en curso");
check(controlGuardado({ control_estado: "no_esta", control_en_pendiente: false }, null, null).enCurso === null, "lo guardado no inventa un pedido en curso");

console.log(fallas === 0 ? `\n${ok} pruebas OK, 0 fallas` : `\n${ok} OK, ${fallas} FALLAS`);
process.exit(fallas ? 1 : 0);
