// Pruebas de Ente y Entidad (src/lib/coberturas/ente-entidad.ts): la lista cerrada, el texto
// que se muestra, el filtro "Ente sin completar" y el mapeo desde la obra social de la planilla.
// Sin base ni red. Todo inventado.
import {
  ENTES,
  ENTIDADES,
  entidadesDe,
  esParValido,
  entidadAlCambiarEnte,
  textoEnteEntidad,
  enteSinCompletar,
  enteEntidadDeObraSocial,
  normalizarEnteEntidad,
} from "./ente-entidad";
import { validarAfiliado } from "./validar";
import {
  armarFilaPadron,
  contarEnteSinCompletar,
  filasParaExcel,
  filtrarPadron,
  FILTROS_VACIOS,
  type FilaPadron,
} from "./padron";
import { filasPedidosParaExcel, type FilaPedidoLista } from "./pedidos-vista";
import { parsearRespuestaBandeja } from "./bandeja-pedidos";
import { ERRORES_COBERTURAS, TEXTOS } from "./textos";
import { codigoDeErrorEnteEntidad, ERRORES_ENTE_ENTIDAD as ERR } from "./ente-entidad-textos";
import { ERRORES_PEDIDOS } from "./pedidos-textos";
import { conEnteEntidadPadron, conEnteEntidadPedidos } from "./importar/con-ente-entidad";
import type { AfiliadoImportable } from "./importar/tipos";
import type { PedidoImportable } from "./importar-pedidos/tipos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// -- la lista (la misma que el check de la base)
check(igual(ENTES, ["Bienestar", "Pensando", "Eminente"]), "los tres entes, en ese orden");
check(igual(entidadesDe("Bienestar"), ["OSYC", "OSMITA", "Bienestar"]), "Bienestar: OSYC, OSMITA, Bienestar");
check(igual(entidadesDe("Pensando"), ["OSFOT", "OSMITA", "OSCEP", "Eminente"]), "Pensando: OSFOT, OSMITA, OSCEP, Eminente");
check(igual(entidadesDe("Eminente"), ["Pensando"]), "Eminente: solo Pensando");
check(igual(entidadesDe(""), []) && igual(entidadesDe(null), []), "sin ente no hay entidades para elegir");
check(igual(entidadesDe("Otro"), []), "un ente que no existe no tiene entidades");
check(igual([...ENTIDADES].sort(), ["Bienestar", "Eminente", "OSCEP", "OSFOT", "OSMITA", "OSYC", "Pensando"]), "las siete entidades distintas");

// -- los 45 cruces: valen exactamente los 8 pares de la lista, los dos vacíos y OSMITA sin ente
const PARES = [
  ["Bienestar", "OSYC"], ["Bienestar", "OSMITA"], ["Bienestar", "Bienestar"],
  ["Pensando", "OSFOT"], ["Pensando", "OSMITA"], ["Pensando", "OSCEP"], ["Pensando", "Eminente"],
  ["Eminente", "Pensando"],
];
let aceptados = 0;
let malos = 0;
for (const ente of [null, "", "Bienestar", "Pensando", "Eminente", "Otro"]) {
  for (const entidad of [null, "", "OSYC", "OSMITA", "Bienestar", "OSFOT", "OSCEP", "Eminente", "Pensando", "XX"]) {
    const vacioE = ente === null || ente === "";
    const vacioN = entidad === null || entidad === "";
    const esperado =
      (vacioE && vacioN) || (vacioE && entidad === "OSMITA") || PARES.some(([a, b]) => a === ente && b === entidad);
    if (esParValido(ente, entidad)) aceptados++;
    if (esParValido(ente, entidad) !== esperado) malos++;
  }
}
check(malos === 0, "esParValido coincide con la lista en todos los cruces");
// 8 pares + (null,null) + (null,OSMITA) + las mismas con "" en lugar de null (4 combinaciones de vacíos por cada una)
check(aceptados === 8 + 4 + 2, "esParValido acepta 8 pares, los vacíos y OSMITA sin ente (con null o con texto vacío)");

// -- al cambiar el ente
check(entidadAlCambiarEnte("Pensando", "OSFOT") === "OSFOT", "cambiar a un ente que admite la entidad la conserva");
check(entidadAlCambiarEnte("Bienestar", "OSFOT") === "", "cambiar a un ente que no admite la entidad la limpia");
check(entidadAlCambiarEnte("Pensando", "OSMITA") === "OSMITA", "OSMITA vale en Pensando");
check(entidadAlCambiarEnte("Bienestar", "OSMITA") === "OSMITA", "y en Bienestar");
check(entidadAlCambiarEnte("Eminente", "") === "Pensando", "con Eminente queda elegida Pensando, que es la única");
check(entidadAlCambiarEnte("Eminente", "OSFOT") === "Pensando", "con Eminente, una entidad que no corresponde pasa a Pensando");
check(entidadAlCambiarEnte("", "OSFOT") === "", "sin ente se limpia la entidad");
check(entidadAlCambiarEnte(null, "OSMITA") === "", "sin ente (null) se limpia la entidad");

// -- el texto
check(textoEnteEntidad("Pensando", "OSFOT") === "Pensando · OSFOT", "texto: ente · entidad");
check(textoEnteEntidad(null, "OSMITA") === "Sin ente · OSMITA", "texto: OSMITA sin ente");
check(textoEnteEntidad("", "OSMITA") === "Sin ente · OSMITA", "texto: ente vacío como OSMITA sin ente");
check(textoEnteEntidad(null, null) === null && textoEnteEntidad("", "") === null, "texto: sin los dos devuelve null (la pantalla pone su aviso)");
check(textoEnteEntidad("Pensando", null) === "Pensando", "texto: solo el ente");

// -- "Ente sin completar"
check(enteSinCompletar(null, "OSMITA") && enteSinCompletar("", "OSMITA"), "ente sin completar: OSMITA sin ente");
check(!enteSinCompletar("Pensando", "OSMITA"), "ente sin completar: OSMITA con ente está completo");
check(!enteSinCompletar(null, null) && !enteSinCompletar("", ""), "ente sin completar: sin los dos no cuenta (no tiene obra social)");
check(!enteSinCompletar("Bienestar", "OSYC"), "ente sin completar: un par completo no cuenta");

// -- mapeo desde la obra social de la planilla
check(igual(enteEntidadDeObraSocial("OSFOT"), { ente: "Pensando", entidad: "OSFOT" }), "planilla: OSFOT -> Pensando / OSFOT");
check(igual(enteEntidadDeObraSocial("OSCEP"), { ente: "Pensando", entidad: "OSCEP" }), "planilla: OSCEP -> Pensando / OSCEP");
check(igual(enteEntidadDeObraSocial("OSYC"), { ente: "Bienestar", entidad: "OSYC" }), "planilla: OSYC -> Bienestar / OSYC");
check(igual(enteEntidadDeObraSocial("EMINENTE"), { ente: "Pensando", entidad: "Eminente" }), "planilla: EMINENTE -> Pensando / Eminente");
check(igual(enteEntidadDeObraSocial("OSMITA"), { ente: null, entidad: "OSMITA" }), "planilla: OSMITA -> entidad OSMITA y ente sin completar");
check(igual(enteEntidadDeObraSocial("osfot"), { ente: "Pensando", entidad: "OSFOT" }), "planilla: sin importar las mayúsculas");
check(igual(enteEntidadDeObraSocial("  Eminente "), { ente: "Pensando", entidad: "Eminente" }), "planilla: sin importar los espacios");
for (const raro of ["UP", "PARTICULAR", "OS VAREADORES", "ACCESMED", "", "OSFOT ACCESMED"]) {
  check(igual(enteEntidadDeObraSocial(raro), { ente: null, entidad: null }), `planilla: "${raro}" queda con los dos vacíos`);
}
check(igual(enteEntidadDeObraSocial(null), { ente: null, entidad: null }), "planilla: sin obra social queda con los dos vacíos");
for (const nombre of ["OSFOT", "OSCEP", "OSYC", "EMINENTE", "OSMITA"]) {
  const { ente, entidad } = enteEntidadDeObraSocial(nombre);
  check(esParValido(ente, entidad), `planilla: el par de ${nombre} es válido`);
}

// -- los importadores suman ente y entidad al lote (solo ellos; el resto del lote no cambia)
const af = (obra: string | null): AfiliadoImportable => ({
  dni: "30111222", cuil: null, apellido_nombre: "Importada Inventada, Ana", es_confidencial: false, codigo_confidencial: null,
  condicion: null, obra_social: obra, plan: null, provincia: null, localidad: null, notas: null, formularios: [],
  formulario_sin_fecha: false, programas: [], medicaciones: [],
});
const lotePadron = conEnteEntidadPadron([af("OSFOT"), af("OSMITA"), af("EMINENTE"), af(null)]);
check(lotePadron.length === 4, "importador del padrón: el lote conserva sus afiliados");
check(lotePadron[0].ente === "Pensando" && lotePadron[0].entidad === "OSFOT", "importador del padrón: OSFOT -> Pensando / OSFOT");
check(lotePadron[1].ente === null && lotePadron[1].entidad === "OSMITA", "importador del padrón: OSMITA -> sin ente");
check(lotePadron[2].ente === "Pensando" && lotePadron[2].entidad === "Eminente", "importador del padrón: EMINENTE -> Pensando / Eminente");
check(lotePadron[3].ente === null && lotePadron[3].entidad === null, "importador del padrón: sin obra social, los dos vacíos");
check(lotePadron[0].obra_social === "OSFOT" && lotePadron[0].dni === "30111222", "importador del padrón: el resto de las claves no cambia");
const original = [af("OSYC")];
conEnteEntidadPadron(original);
check(!("ente" in original[0]), "importador del padrón: no modifica el lote que recibe");
const pedido = (obra: string | null) =>
  ({
    importacion_clave: "imp:inventada_0001", dni: "30111222",
    afiliado: { cuil: null, cuil_titular: null, apellido_nombre: "Pedida Inventada, Ana", es_confidencial: false, codigo_confidencial: null,
      obra_social: obra, plan: null, provincia: null, localidad: null, circuito: "estandar", activo: true },
  }) as unknown as PedidoImportable;
const lotePedidos = conEnteEntidadPedidos([pedido("OSYC"), pedido("OSCEP"), pedido(null)]);
const afs = lotePedidos.map((p) => p.afiliado as unknown as Record<string, unknown>);
check(afs[0].ente === "Bienestar" && afs[0].entidad === "OSYC", "importador de pedidos: OSYC -> Bienestar / OSYC");
check(afs[1].ente === "Pensando" && afs[1].entidad === "OSCEP", "importador de pedidos: OSCEP -> Pensando / OSCEP");
check(afs[2].ente === null && afs[2].entidad === null, "importador de pedidos: sin obra social, los dos vacíos");
check(lotePedidos[0].importacion_clave === "imp:inventada_0001" && afs[0].obra_social === "OSYC", "importador de pedidos: el resto de las claves no cambia");

// -- el formulario de alta y edición
const baseForm = {
  dni: "30.111.222", cuil: "", cuilTitular: "", apellidoNombre: "Pérez Inventado, Juana", esConfidencial: false, codigoConfidencial: "",
  condicion: "titular", plan: "", provincia: "", localidad: "", circuito: "estandar", lugarRetiro: "", notas: "", programas: [],
};
const conForm = (cambios: Record<string, unknown>) => validarAfiliado({ ...baseForm, ...cambios });
let vf = conForm({ ente: "Pensando", entidad: "OSFOT" });
check(vf.ok && vf.datos.ente === "Pensando" && vf.datos.entidad === "OSFOT", "formulario: un par válido se manda");
vf = conForm({ ente: "", entidad: "" });
check(vf.ok && vf.datos.ente === null && vf.datos.entidad === null, "formulario: los dos vacíos se mandan como null (se limpian)");
vf = conForm({});
check(vf.ok && !("ente" in vf.datos) && !("entidad" in vf.datos), "formulario: sin ente ni entidad en el formulario no se mandan (la base conserva)");
vf = conForm({ ente: "Eminente", entidad: "Pensando" });
check(vf.ok && vf.datos.entidad === "Pensando", "formulario: Eminente con Pensando");
vf = conForm({ ente: "", entidad: "OSMITA" });
check(vf.ok && vf.datos.ente === null && vf.datos.entidad === "OSMITA", "formulario: OSMITA sin ente (el caso que ya venía así) se manda");
check(!conForm({ ente: "Pensando", entidad: "" }).ok && !conForm({ ente: "", entidad: "OSFOT" }).ok, "formulario: o van los dos o ninguno");
check(!conForm({ ente: "Pensando", entidad: "OSYC" }).ok && !conForm({ ente: "Bienestar", entidad: "OSFOT" }).ok, "formulario: la entidad tiene que ser del ente");
check(!conForm({ ente: "Otro", entidad: "OSFOT" }).ok && !conForm({ ente: "Pensando", entidad: "XX" }).ok, "formulario: ente y entidad de la lista");
check(!conForm({ ente: 5, entidad: "OSFOT" }).ok && !conForm({ ente: "Pensando", entidad: ["OSFOT"] }).ok, "formulario: ente y entidad son texto");
const errEnte = (c: Record<string, unknown>) => { const r = conForm(c); return r.ok ? "" : r.error; };
check(errEnte({ ente: "Pensando", entidad: "" }) === ERR.ente_entidad_incompleto, "formulario: el mensaje de ente sin entidad");
check(errEnte({ ente: "Pensando", entidad: "OSYC" }) === ERR.entidad_no_corresponde, "formulario: el mensaje de entidad que no corresponde");
check(errEnte({ ente: "Otro", entidad: "OSFOT" }) === ERR.ente_invalido && errEnte({ ente: "Pensando", entidad: "XX" }) === ERR.entidad_invalida, "formulario: los mensajes de ente o entidad inválidos");
vf = conForm({ obraSocialId: "3", ente: "Pensando", entidad: "OSFOT" });
check(vf.ok && vf.datos.obra_social_id === 3, "formulario: la llamada de antes con obra social sigue andando");
check(conForm({ ente: "Pensando", entidad: "OSFOT" }).ok && !("obra_social_id" in (conForm({ ente: "Pensando", entidad: "OSFOT" }) as { datos: object }).datos),
  "formulario: sin obra social en el formulario no se manda (queda como dato histórico en la base)");

// -- el padrón: la fila, los filtros, el conteo y el Excel
const afiBase = {
  id: 1, dni: "30111222", apellidoNombre: "Inventada, Ana", esConfidencial: false, codigoConfidencial: null, circuito: "estandar" as const,
  activo: true, formularioSinFecha: false,
};
const mk = (id: number, ente: string | null, entidad: string | null, extra: Record<string, unknown> = {}): FilaPadron =>
  armarFilaPadron({ ...afiBase, id, ente, entidad, ...extra }, { programas: [], fechaFormulario: null }, "2026-12-16");
const filasP = [
  mk(1, "Pensando", "OSFOT"), mk(2, "Pensando", "OSMITA"), mk(3, "Bienestar", "OSYC"), mk(4, null, "OSMITA"),
  mk(5, null, null), mk(6, null, "OSMITA", { activo: false }), mk(7, "Eminente", "Pensando"),
];
const ids = (l: readonly FilaPadron[]) => l.map((f) => f.id).join();
check(filasP[0].ente === "Pensando" && filasP[0].entidad === "OSFOT", "fila del padrón: lleva ente y entidad");
check(armarFilaPadron(afiBase, { programas: [], fechaFormulario: null }, "2026-12-16").ente === null, "fila del padrón: sin ente es null");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, ente: "Pensando" })) === "1,2", "filtro por ente");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, entidad: "OSMITA" })) === "2,4", "filtro por entidad (solo activos)");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, ente: "Pensando", entidad: "OSMITA" })) === "2", "filtro por ente y entidad juntos");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, enteSinCompletar: true })) === "4", "filtro 'Ente sin completar': solo OSMITA sin ente (sin los de baja)");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, enteSinCompletar: true, verInactivos: true })) === "4,6", "filtro 'Ente sin completar' con los de baja");
check(ids(filtrarPadron(filasP, { ...FILTROS_VACIOS, enteSinCompletar: true, entidad: "OSMITA", ente: "Pensando" })) === "", "filtro 'Ente sin completar' con un ente elegido no encuentra a nadie");
check(contarEnteSinCompletar(filasP, false) === 1 && contarEnteSinCompletar(filasP, true) === 2, "cantidad de 'Ente sin completar': sin y con los de baja");
check(ids(filtrarPadron(filasP, FILTROS_VACIOS)) === "1,2,3,4,5,7", "sin filtros siguen estando todos los activos");
const exP = filasParaExcel(filasP);
check(exP[0]["Ente"] === "Pensando" && exP[0]["Entidad"] === "OSFOT" && exP[3]["Ente"] === "" && exP[3]["Entidad"] === "OSMITA" && exP[4]["Entidad"] === "",
  "Excel del padrón: columnas Ente y Entidad (vacías si faltan)");
check(!Object.keys(exP[0]).includes("Obra social"), "Excel del padrón: ya no hay columna de obra social");

// -- los pedidos: la bandeja y el Excel
const crudo = (extra: Record<string, unknown> = {}) => ({
  id: 7, numero: 1007, afiliado_id: 3, afiliado_nombre: "Pérez Inventado, Juan", afiliado_dni: "30111222", es_confidencial: false,
  ente: "Pensando", entidad: "OSCEP", circuito: "estandar", estado: "recibida", fecha_recepcion: "2026-12-01", fecha_autorizacion: null,
  fecha_dispensa: null, precio_guia: "1000.50", drogueria_adjudicada: null, monto_adjudicado: null, cantidad_cotizaciones: 2,
  sur_estado: "pendiente", total_sur: 500, cantidad_items: 2, primer_item: { descripcion: "Insulina", cantidad: "2.00" },
  lugar_entrega: null, observaciones: null, importado: false, ...extra,
});
const respuesta = parsearRespuestaBandeja({
  total: 2, conteo: null, kpis: null, sur: null, filas: [crudo(), crudo({ id: 8, ente: null, entidad: "OSMITA" }), crudo({ id: 9, ente: "Bienestar", entidad: "OSFOT" })],
});
const filasB = respuesta?.filas ?? [];
check(filasB[0]?.ente === "Pensando" && filasB[0]?.entidad === "OSCEP", "bandeja de pedidos: lee ente y entidad");
check(filasB[1]?.ente === null && filasB[1]?.entidad === "OSMITA", "bandeja de pedidos: OSMITA sin ente");
check(filasB[2]?.ente === null && filasB[2]?.entidad === null, "bandeja de pedidos: un par que no es de la lista no se muestra");
const exB = filasB.length ? filasPedidosParaExcel(filasB as FilaPedidoLista[]) : [];
check(exB[0]?.["Ente"] === "Pensando" && exB[0]?.["Entidad"] === "OSCEP" && !Object.keys(exB[0] ?? {}).includes("Obra social"), "Excel de pedidos: columnas Ente y Entidad");

// -- textos de los códigos de error
const codigosEnte = Object.keys(ERR);
check(codigosEnte.length === 4 && codigosEnte.every((c) => ERR[c]), "hay un texto para cada código nuevo de la base");
const otros = [...Object.keys(ERRORES_COBERTURAS), ...Object.keys(ERRORES_PEDIDOS)];
check(codigosEnte.every((a) => [...codigosEnte, ...otros].every((b) => a === b || !b.includes(a))), "ningún código nuevo está contenido en otro ni contiene a otro");
check(codigoDeErrorEnteEntidad("P0001: entidad_no_corresponde") === "entidad_no_corresponde" && codigoDeErrorEnteEntidad("dni_repetido") === null, "se reconoce el código en el mensaje de la base");

// -- que no queden los textos de obra social en el módulo (salvo al leer la planilla)
check(!JSON.stringify(Object.values(TEXTOS).filter((v) => typeof v === "string")).toLowerCase().includes("obra social"), "TEXTOS: ningún texto de pantalla dice 'obra social'");

// -- lo que llega de la base o del navegador
check(igual(normalizarEnteEntidad("Pensando", "OSFOT"), { ente: "Pensando", entidad: "OSFOT" }), "normalizar: un par válido pasa");
check(igual(normalizarEnteEntidad(null, "OSMITA"), { ente: null, entidad: "OSMITA" }), "normalizar: OSMITA sin ente pasa");
check(igual(normalizarEnteEntidad("", ""), { ente: null, entidad: null }), "normalizar: los vacíos pasan a null");
check(igual(normalizarEnteEntidad("Pensando", "OSYC"), { ente: null, entidad: null }), "normalizar: un par que no es de la lista no se muestra");
check(igual(normalizarEnteEntidad(5, {}), { ente: null, entidad: null }), "normalizar: lo que no es texto no se muestra");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
