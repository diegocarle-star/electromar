// Pruebas de las funciones puras de Novedades (sin base ni red).
import {
  diaMesLargo,
  diaMesValido,
  diasEntre,
  esFechaISO,
  estaDestacado,
  estaEnInicio,
  faltanDias,
  fechaCorta,
  fechaEnAnio,
  fechaLarga,
  hoyAR,
  proximaFecha,
  proximas,
  sumarDias,
  textoFaltan,
} from "./fechas";
import { codigoDeError, largo, parrafos, validarComunicado, validarCumple, validarEfemeride } from "./validar";
import { ERRORES_NOVEDADES, TEXTOS } from "./textos";
import {
  claveCumple,
  claveCumplePropio,
  claveEfemeride,
  claveHoraExtra,
  claveInasistencia,
  claveTareaHabilitada,
  claveTareaPorVencer,
  claveTareaTarde,
  claveTareaVencida,
  esClaveAviso,
} from "./avisos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- "Hoy" en Argentina, cerca de la medianoche UTC ---
check(hoyAR(new Date("2026-11-18T01:30:00Z")) === "2026-11-17", "01:30 UTC del 18 = todavía 17 en Argentina (22:30)");
check(hoyAR(new Date("2026-11-18T02:59:59Z")) === "2026-11-17", "02:59:59 UTC = 23:59:59 del 17 en Argentina");
check(hoyAR(new Date("2026-11-18T03:00:00Z")) === "2026-11-18", "03:00 UTC = medianoche del 18 en Argentina");
check(hoyAR(new Date("2026-11-17T12:00:00Z")) === "2026-11-17", "mediodía: mismo día");
check(hoyAR(new Date("2027-01-01T02:00:00Z")) === "2026-12-31", "año nuevo en UTC sigue siendo 31/12 en Argentina");
check(hoyAR(new Date("2026-07-01T02:00:00Z")) === "2026-06-30", "en invierno también (Argentina no cambia la hora)");

// --- sumar y restar días ---
check(sumarDias("2026-12-28", 5) === "2027-01-02", "28/12 + 5 = 2/1 del año siguiente");
check(sumarDias("2028-02-28", 1) === "2028-02-29", "año bisiesto: existe el 29/2");
check(sumarDias("2027-02-28", 1) === "2027-03-01", "año no bisiesto: del 28/2 al 1/3");
check(sumarDias("2026-03-01", -1) === "2026-02-28", "restar días");
check(diasEntre("2026-12-28", "2027-01-02") === 5, "días entre fechas cruzando el año");

// --- día y mes válidos (sin año) ---
check(diaMesValido(29, 2), "29/2 es válido");
for (const [d, m] of [[30, 2], [31, 4], [31, 6], [31, 9], [31, 11], [0, 1], [1, 13], [32, 1], [1, 0], [1.5, 3]]) {
  check(!diaMesValido(d, m), `${d}/${m} no es válido`);
}
check(diaMesValido(31, 12) && diaMesValido(30, 4) && diaMesValido(1, 1), "31/12, 30/4 y 1/1 son válidos");

// --- 29 de febrero ---
check(fechaEnAnio(29, 2, 2027) === "2027-02-28", "29/2 en año no bisiesto pasa al 28/2");
check(fechaEnAnio(29, 2, 2028) === "2028-02-29", "29/2 en año bisiesto queda");
check(fechaEnAnio(29, 2, 2100) === "2100-02-28", "2100 no es bisiesto (divisible por 100)");
check(fechaEnAnio(29, 2, 2000) === "2000-02-29", "2000 sí (divisible por 400)");
check(faltanDias(29, 2, "2027-02-28") === 0, "el 28/2/2027 se festeja el del 29/2");
check(faltanDias(29, 2, "2028-02-28") === 1, "en 2028 falta un día");
check(proximaFecha(29, 2, "2027-03-01") === "2028-02-29", "pasado el 28/2, el próximo es en 2028");

// --- fin de año ---
check(proximaFecha(2, 1, "2026-12-28") === "2027-01-02", "desde el 28/12, el 2/1 es el del año siguiente");
check(faltanDias(2, 1, "2026-12-28") === 5, "faltan 5 días");
check(faltanDias(17, 11, "2026-11-17") === 0, "hoy: faltan 0");
check(faltanDias(16, 11, "2026-11-17") === 364, "ayer: falta casi un año");

// --- textos de fechas ---
check(textoFaltan(0) === "Hoy" && textoFaltan(1) === "Mañana" && textoFaltan(5) === "En 5 días", "texto de cuántos faltan");
check(fechaLarga("2026-11-17") === "martes 17 de noviembre", "fecha larga: martes 17 de noviembre");
check(fechaLarga("2027-01-01") === "viernes 1 de enero", "fecha larga: viernes 1 de enero");
check(fechaLarga("2028-02-29") === "martes 29 de febrero", "fecha larga del 29/2");
check(diaMesLargo(9, 7) === "9 de julio", "día y mes largo");
check(fechaCorta("2026-01-05") === "05/01/2026", "fecha corta con ceros");

// --- comunicado destacado hoy ---
check(estaDestacado({ estado: "publicado", destacarHasta: "2026-11-17" }, "2026-11-17"), "destacado hasta hoy: se muestra");
check(!estaDestacado({ estado: "publicado", destacarHasta: "2026-11-16" }, "2026-11-17"), "destacado hasta ayer: no");
check(!estaDestacado({ estado: "publicado", destacarHasta: null }, "2026-11-17"), "sin fecha: no");
check(!estaDestacado({ estado: "archivado", destacarHasta: "2026-12-01" }, "2026-11-17"), "archivado: no");
check(!estaDestacado({ estado: "borrador", destacarHasta: "2026-12-01" }, "2026-11-17"), "borrador: no");

// --- próximas efemérides ---
const efs = [
  { dia: 20, mes: 11, titulo: "En 3" },
  { dia: 17, mes: 11, titulo: "Hoy" },
  { dia: 16, mes: 11, titulo: "Ayer" },
  { dia: 2, mes: 1, titulo: "Año nuevo +2" },
];
const p = proximas(efs, "2026-11-17", 30);
check(p.map((x) => x.titulo).join(",") === "Hoy,En 3", "próximas 30 días: hoy y en 3, ordenadas (ayer no)");
check(p[0].faltan === 0 && p[0].fecha === "2026-11-17", "con fecha y cuántos faltan");
check(proximas(efs, "2026-12-28", 7).map((x) => x.titulo).join(",") === "Año nuevo +2", "cruzan fin de año");
check(proximas(efs, "2026-11-17", 0).map((x) => x.titulo).join(",") === "Hoy", "0 días = solo hoy");

// --- fechas ISO ---
check(esFechaISO("2026-11-17") && esFechaISO("2028-02-29"), "fechas ISO válidas");
check(!esFechaISO("2027-02-29") && !esFechaISO("2026-13-01") && !esFechaISO("17/11/2026") && !esFechaISO(""), "fechas ISO inválidas");

// --- validar comunicado ---
const base = { titulo: "Nuevo horario", cuerpo: "Texto", enlace: "", pideConfirmacion: false, destacarHasta: "" };
let v = validarComunicado({ ...base, titulo: "  Nuevo horario  ", cuerpo: "\n Texto \n" });
check(v.ok && v.datos.titulo === "Nuevo horario" && v.datos.cuerpo === "Texto" && v.datos.enlace === null && v.datos.destacar_hasta === null, "comunicado válido, limpio, sin enlace ni fecha");
check(!validarComunicado({ ...base, titulo: "ab" }).ok, "título de 2: no");
check(validarComunicado({ ...base, titulo: "abc" }).ok, "título de 3: sí");
check(!validarComunicado({ ...base, titulo: "x".repeat(121) }).ok, "título de 121: no");
check(validarComunicado({ ...base, titulo: "😀".repeat(120) }).ok, "120 emojis cuentan 120 (como la base)");
check(!validarComunicado({ ...base, titulo: "Dos\nlíneas" }).ok, "título en dos líneas: no");
check(!validarComunicado({ ...base, cuerpo: "   " }).ok, "cuerpo vacío: no");
check(validarComunicado({ ...base, cuerpo: "x".repeat(5000) }).ok && !validarComunicado({ ...base, cuerpo: "x".repeat(5001) }).ok, "cuerpo hasta 5000");
check(!validarComunicado({ ...base, enlace: "http://ejemplo.com" }).ok, "enlace sin https: no");
check(!validarComunicado({ ...base, enlace: "javascript:alert(1)" }).ok, "enlace javascript: no");
check(!validarComunicado({ ...base, enlace: "https://con espacio.com" }).ok, "enlace con espacio: no");
v = validarComunicado({ ...base, enlace: " https://ejemplo.com/a " });
check(v.ok && v.datos.enlace === "https://ejemplo.com/a", "enlace https: sí (sin espacios de las puntas)");
check(!validarComunicado({ ...base, destacarHasta: "2027-02-30" }).ok, "destacar hasta con fecha inexistente: no");
v = validarComunicado({ ...base, destacarHasta: "2026-11-24", pideConfirmacion: true });
check(v.ok && v.datos.destacar_hasta === "2026-11-24" && v.datos.pide_confirmacion, "destacar hasta y pide confirmación");
check(!validarComunicado({ ...base, titulo: undefined }).ok, "datos faltantes: no");

// --- validar efeméride y cumpleaños ---
const ef = { dia: 17, mes: 11, titulo: "Día inventado", descripcion: "", enlace: "", activa: true };
let e = validarEfemeride(ef);
check(e.ok && e.datos.descripcion === null && e.datos.enlace === null, "efeméride válida");
check(!validarEfemeride({ ...ef, dia: 31, mes: 4 }).ok, "efeméride 31/4: no");
check(validarEfemeride({ ...ef, dia: 29, mes: 2 }).ok, "efeméride 29/2: sí");
check(!validarEfemeride({ ...ef, descripcion: "x".repeat(501) }).ok, "descripción de 501: no");
e = validarEfemeride({ ...ef, dia: "5", mes: "3", activa: false });
check(e.ok && e.datos.dia === 5 && e.datos.mes === 3 && !e.datos.activa, "efeméride con día y mes de un formulario (texto)");
check(validarCumple(29, 2).ok && !validarCumple(30, 2).ok && !validarCumple("x", 1).ok, "cumpleaños: 29/2 sí, 30/2 y basura no");

// --- párrafos y errores ---
check(parrafos("Uno\n\nDos\n  \n\nTres").join("|") === "Uno|Dos|Tres", "párrafos separados por líneas en blanco");
check(parrafos("Uno\nsigue").length === 1, "un salto simple no corta el párrafo");
check(largo("😀a") === 2, "largo cuenta un emoji como 1");
check(codigoDeError("ERROR: comunicado_publicado_no_se_edita", Object.keys(ERRORES_NOVEDADES)) === "comunicado_publicado_no_se_edita", "reconoce el código de error de la base");
check(codigoDeError("otra cosa", Object.keys(ERRORES_NOVEDADES)) === null, "un error desconocido no se traduce");
check(TEXTOS.respuestasNuevas(1).includes("1 respuesta nueva") && TEXTOS.respuestasNuevas(3).includes("3 respuestas nuevas"), "singular y plural de respuestas");
check(TEXTOS.cumpleHoy("Ana Ejemplo") === "Hoy cumple Ana Ejemplo", "texto del cumpleaños");
check(TEXTOS.cumplePropio("Ana Ejemplo") === "¡Feliz cumpleaños, Ana Ejemplo!", "texto del cumpleañero");

// --- comunicados en el inicio e "Importante" (F2 de Baltazar) ---
const comPub = (destacarHasta: string | null, pideConfirmacion: boolean) => ({ estado: "publicado", destacarHasta, pideConfirmacion });
check(estaEnInicio(comPub("2026-11-30", false), "2026-11-27", null), "inicio: destacado y sin leer → está");
check(!estaEnInicio(comPub("2026-11-20", false), "2026-11-27", null), "inicio: ya no destacado y sin confirmación → no está");
check(estaEnInicio(comPub("2026-11-20", true), "2026-11-27", null), "inicio: pide confirmación y no confirmó → sigue aunque ya no esté destacado");
check(!estaEnInicio(comPub("2026-11-30", true), "2026-11-27", "2026-11-27T12:00:00Z"), "inicio: confirmado → ya no está, aunque siga destacado");
check(!estaEnInicio(comPub("2026-11-30", false), "2026-11-27", "2026-11-27T12:00:00Z"), "inicio: leído → ya no está");
check(!estaEnInicio({ estado: "archivado", destacarHasta: "2026-11-30", pideConfirmacion: true }, "2026-11-27", null), "inicio: un archivado nunca está");
const baseCom = { titulo: "Comunicado de prueba", cuerpo: "Texto inventado.", enlace: "", pideConfirmacion: false, destacarHasta: "" };
const imp = validarComunicado({ ...baseCom, importante: true });
check(imp.ok && imp.datos.importante === true, "comunicado: importante se guarda");
const noImp = validarComunicado(baseCom);
check(noImp.ok && noImp.datos.importante === false, "comunicado: sin marcar, no es importante");
const raro = validarComunicado({ ...baseCom, importante: "si" });
check(raro.ok && raro.datos.importante === false, "comunicado: solo true cuenta como importante");
check(TEXTOS.importante === "Importante" && TEXTOS.pendientesFaltan(1) === "Le falta 1" && TEXTOS.pendientesFaltan(3) === "Le faltan 3", "textos de importantes y pendientes");

// --- claves de los avisos leídos (27/11) ---
const VENCE = "2026-11-25T20:30:00+00:00"; // como viene de la base
const NUEVA = "2026-11-27T21:00:00.000Z";
const t12 = { id: 12, venceEn: VENCE, habilitadaHasta: null };
const t12h = { id: 12, venceEn: VENCE, habilitadaHasta: NUEVA };
check(claveTareaPorVencer(t12) === "tarea:12:por_vencer:2026-11-25T20:30:00.000Z", "clave 'por vencer' con la fecha en formato fijo");
check(claveTareaPorVencer(t12h) === "tarea:12:por_vencer:2026-11-27T21:00:00.000Z", "'por vencer' de una habilitada: contra la nueva fecha");
check(claveTareaPorVencer({ ...t12, venceEn: "2026-11-26T20:30:00Z" }) !== claveTareaPorVencer(t12), "si el admin cambia el plazo, la clave cambia (el aviso vuelve)");
const antesDeLaNueva = new Date("2026-11-26T12:00:00Z");
const despuesDeLaNueva = new Date("2026-11-28T12:00:00Z");
check(claveTareaVencida(t12, antesDeLaNueva) === "tarea:12:vencida:2026-11-25T20:30:00.000Z", "vencida: desde la fecha original");
check(claveTareaVencida(t12h, antesDeLaNueva) === claveTareaVencida(t12, antesDeLaNueva), "habilitada y vigente: para los admins sigue siendo el mismo aviso");
check(claveTareaVencida(t12h, despuesDeLaNueva) === "tarea:12:vencida:2026-11-27T21:00:00.000Z", "pasada la nueva fecha: clave nueva (el aviso vuelve aunque se hubiera leído)");
check(claveTareaHabilitada(t12h) === "tarea:12:habilitada:2026-11-27T21:00:00.000Z", "clave 'habilitada' con la nueva fecha");
check(claveTareaHabilitada({ ...t12h, habilitadaHasta: "2026-11-29T21:00:00Z" }) !== claveTareaHabilitada(t12h), "si la vuelven a habilitar con otra fecha, aviso nuevo");
check(claveTareaTarde({ id: 7 }) === "tarea:7:tarde", "clave 'completada tarde'");
check(claveEfemeride(3, "2026-11-27") === "efemeride:3:2026" && claveEfemeride(3, "2027-11-27") !== claveEfemeride(3, "2026-11-27"), "efeméride: una vez por año");
check(claveCumple("2026-11-27", "Beto Prueba") === "cumple:2026-11-27:Beto Prueba", "cumpleaños de otro: día y nombre");
check(claveCumplePropio("2026-11-27") === "cumple-propio:2026", "cumpleaños propio: una vez por año");
check([...claveCumple("2026-11-27", "x".repeat(400))].length <= 200, "un nombre larguísimo no pasa los 200 caracteres");
for (const c of [claveTareaPorVencer(t12), claveTareaVencida(t12h, despuesDeLaNueva), claveTareaHabilitada(t12h), claveTareaTarde({ id: 1 }), claveEfemeride(1, "2026-01-01"), claveCumple("2026-01-01", "Ñandú Pérez"), claveCumplePropio("2026-01-01")]) {
  check(esClaveAviso(c), `la clave "${c}" cumple el formato de la base`);
}
check(!esClaveAviso("otra:cosa") && !esClaveAviso("") && !esClaveAviso("tarea:1\nx") && !esClaveAviso(42) && !esClaveAviso("tarea:" + "x".repeat(195)), "claves inválidas: tipo desconocido, vacía, con salto, no texto o de 201");
check(esClaveAviso("tarea:" + "x".repeat(194)), "200 caracteres justos sí");
check(esClaveAviso(claveHoraExtra(9, "aprobada", "2026-12-16T15:00:00Z")), "claveHoraExtra cumple formato válido");

// Inasistencias (campana del empleado): mismo formato que exige la base.
check(claveInasistencia(7, "justificada", "2026-12-20T10:00:00Z") === "inasistencia:7:justificada:2026-12-20T10:00:00.000Z", "claveInasistencia: id, estado e instante en ISO");
check(claveInasistencia(7, "certificado", "2026-12-20T10:00:00+00:00") === "inasistencia:7:certificado:2026-12-20T10:00:00.000Z", "claveInasistencia: mismo formato venga el instante como venga");
check(claveInasistencia(7, "certificado", "2026-12-21T10:00:00Z") !== claveInasistencia(7, "certificado", "2026-12-20T10:00:00Z"), "claveInasistencia: un pedido nuevo vuelve a avisar");
check(esClaveAviso(claveInasistencia(7, "no_justificada", "2026-12-20T10:00:00Z")) && esClaveAviso(claveInasistencia(7, "certificado", "2026-12-20T10:00:00Z")), "claveInasistencia cumple el formato de la base");
check(!esClaveAviso("inasistencias:7:certificado:x") && !esClaveAviso("inasistencia"), "otros prefijos parecidos no pasan");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
process.exit(fallas ? 1 : 0);
