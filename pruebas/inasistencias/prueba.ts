// Pruebas de las funciones puras de Inasistencias (sin base ni red). Todo inventado.
import { register } from "node:module";

register(new URL("../presencia/resolver.mjs", import.meta.url));

const { MOTIVOS, ESTADOS_INASISTENCIA } = await import("../../src/lib/inasistencias/tipos");
const {
  ERRORES_INASISTENCIAS,
  ERROR_GENERICO_INASISTENCIAS,
  NOMBRE_ESTADO,
  NOMBRE_MOTIVO,
  textoDeErrorInasistencia,
} = await import("../../src/lib/inasistencias/textos");
const { validarAviso, validarMotivo, validarResolucion } = await import("../../src/lib/inasistencias/validar");
const { ordenarParaAdmin, rangoDelMes, superponer } = await import("../../src/lib/inasistencias/dias");
const { esRutaCertificado, rutaCertificado, validarArchivos, MAX_ARCHIVOS } = await import(
  "../../src/lib/inasistencias/archivos"
);
const { diasEnElMes, etiquetaDelMes, mesesParaSelector, registroDelMes } = await import(
  "../../src/lib/inasistencias/registro"
);
const { armarContenidoPushInasistencia } = await import("../../src/lib/push/validar");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- validarAviso: bordes de fechas (hoy = 21/12/2026) ---
const HOY = "2026-12-21";
const aviso = (o: Partial<{ desde: string; hasta: string; motivo: string; comentario: string | null }> = {}) => ({
  desde: HOY,
  hasta: HOY,
  motivo: "enfermedad",
  comentario: null,
  ...o,
});
const errorDe = (r: { ok: boolean; error?: string }) => (r.ok ? null : (r.error ?? null));

check(validarAviso(aviso(), HOY).ok, "aviso de hoy, un solo día, es válido");
check(validarAviso(aviso({ desde: "2026-11-21", hasta: "2026-11-21" }), HOY).ok, "30 días atrás es válido");
check(
  errorDe(validarAviso(aviso({ desde: "2026-11-20", hasta: "2026-11-20" }), HOY)) === ERRORES_INASISTENCIAS.fechas_invalidas,
  "31 días atrás se rechaza con el texto de fechas inválidas",
);
check(validarAviso(aviso({ desde: HOY, hasta: "2027-02-18" }), HOY).ok, "60 días contando los dos extremos es válido");
check(!validarAviso(aviso({ desde: HOY, hasta: "2027-02-19" }), HOY).ok, "61 días se rechaza");
check(validarAviso(aviso({ desde: "2027-12-21", hasta: "2027-12-21" }), HOY).ok, "hoy + 365 días es válido");
check(!validarAviso(aviso({ desde: "2027-12-22", hasta: "2027-12-22" }), HOY).ok, "hoy + 366 días se rechaza");
check(!validarAviso(aviso({ desde: "2026-12-22", hasta: "2026-12-21" }), HOY).ok, "hasta anterior a desde se rechaza");
check(!validarAviso(aviso({ desde: "2026-02-30", hasta: "2026-02-30" }), HOY).ok, "una fecha que no existe se rechaza");
check(!validarAviso(aviso({ desde: "21/12/2026" }), HOY).ok, "una fecha con otro formato se rechaza");
check(!validarAviso(aviso({ desde: "" }), HOY).ok, "una fecha vacía se rechaza");

// --- validarAviso: motivo y comentario ---
check(
  errorDe(validarAviso(aviso({ motivo: "otro" }), HOY)) === ERRORES_INASISTENCIAS.comentario_obligatorio,
  '"otro" sin comentario pide el comentario',
);
check(!validarAviso(aviso({ motivo: "otro", comentario: "  ab  " }), HOY).ok, '"otro" con 2 letras se rechaza');
check(validarAviso(aviso({ motivo: "otro", comentario: " Trámite  " }), HOY).ok, '"otro" con comentario es válido');
check(!validarAviso(aviso({ comentario: "a".repeat(501) }), HOY).ok, "un comentario de 501 caracteres se rechaza");
check(validarAviso(aviso({ comentario: "a".repeat(500) }), HOY).ok, "un comentario de 500 caracteres es válido");
check(
  errorDe(validarAviso(aviso({ motivo: "vacaciones" }), HOY)) === ERRORES_INASISTENCIAS.motivo_invalido,
  "un motivo fuera de la lista se rechaza",
);
const limpio = validarAviso(aviso({ comentario: "   " }), HOY);
check(limpio.ok && limpio.datos.comentario === null, "un comentario en blanco queda en null");
const recortado = validarAviso(aviso({ comentario: "  Fiebre   alta  " }), HOY);
check(recortado.ok && recortado.datos.comentario === "Fiebre alta", "el comentario se recorta y junta espacios");
check(MOTIVOS.length === 8, "hay ocho motivos");

// --- validarMotivo / validarResolucion ---
check(validarMotivo("", false).ok, "motivo opcional vacío es válido");
check(!validarMotivo("  ", true).ok, "motivo obligatorio en blanco se rechaza");
check(!validarMotivo("a".repeat(501), false).ok, "motivo de más de 500 se rechaza");
check(
  errorDe(validarResolucion({ estado: "no_justificada", motivo: "" })) === ERRORES_INASISTENCIAS.motivo_obligatorio,
  "no justificada exige motivo",
);
check(validarResolucion({ estado: "justificada", motivo: "" }).ok, "justificada sin motivo es válida");
check(!validarResolucion({ estado: "justificada", motivo: "", esCambio: true }).ok, "cambiar una decisión exige motivo");
check(!validarResolucion({ estado: "avisada", motivo: "x" }).ok, "no se resuelve como avisada");
check(!validarResolucion({ estado: "cancelada", motivo: "x" }).ok, "no se resuelve como cancelada");
const res = validarResolucion({ estado: "justificada", motivo: "  Certificado ok " });
check(res.ok && res.datos.motivo === "Certificado ok" && res.datos.estado === "justificada", "resolución limpia el motivo");

// --- superponer ---
const P = "perfil-1";
const av = (desde: string, hasta: string, estado: string, perfil = P) => ({ perfil_id: perfil, desde, hasta, estado });
const A = [av("2026-12-10", "2026-12-12", "avisada")] as never;
for (const fijo of ["feriado", "libre", "sin_horario"] as const) {
  check(superponer(fijo, P, "2026-12-11", A) === fijo, `${fijo} manda sobre el aviso`);
}
for (const cubierto of ["en_curso", "llegada_tarde", "incompleto", "ausente"] as const) {
  check(superponer(cubierto, P, "2026-12-11", A) === "aviso", `${cubierto} cubierto por un aviso pasa a "aviso"`);
}
check(superponer("a_tiempo", P, "2026-12-11", A) === "aviso", "cualquier estado de un día laborable cubierto cambia (spec 3)");
check(superponer("ausente", P, "2026-12-10", A) === "aviso", "el día desde cuenta");
check(superponer("ausente", P, "2026-12-12", A) === "aviso", "el día hasta cuenta");
check(superponer("ausente", P, "2026-12-09", A) === "ausente", "el día anterior a desde no cuenta");
check(superponer("ausente", P, "2026-12-13", A) === "ausente", "el día posterior a hasta no cuenta");
check(superponer("ausente", "otra", "2026-12-11", A) === "ausente", "el aviso de otra persona no cuenta");
check(
  superponer("ausente", P, "2026-12-11", [av("2026-12-10", "2026-12-12", "cancelada")] as never) === "ausente",
  "una cancelada no cuenta",
);
check(
  superponer("ausente", P, "2026-12-11", [av("2026-12-10", "2026-12-12", "justificada")] as never) === "justificada",
  "justificada → justificada",
);
check(
  superponer("ausente", P, "2026-12-11", [av("2026-12-10", "2026-12-12", "no_justificada")] as never) === "no_justificada",
  "no justificada → no_justificada",
);
check(superponer("ausente", P, "2026-12-11", []) === "ausente", "sin avisos queda el estado original");

// --- rangoDelMes / ordenarParaAdmin ---
check(JSON.stringify(rangoDelMes("2026-02")) === JSON.stringify({ desde: "2026-02-01", hasta: "2026-02-28" }), "rango de febrero 2026");
check(rangoDelMes("2028-02")?.hasta === "2028-02-29", "febrero bisiesto");
check(rangoDelMes("2026-13") === null && rangoDelMes("2026-1") === null && rangoDelMes("hola") === null, "mes inválido → null");
const filas = [
  { id: 1, estado: "justificada", desde: "2026-12-20" },
  { id: 2, estado: "avisada", desde: "2026-12-01" },
  { id: 3, estado: "no_justificada", desde: "2026-12-25" },
  { id: 4, estado: "avisada", desde: "2026-12-05" },
];
check(ordenarParaAdmin(filas).map((f) => f.id).join() === "4,2,3,1", "pendientes primero, después por fecha descendente");
check(filas[0].id === 1, "ordenar no modifica la lista original");

// --- textos: un texto para cada código de la base ---
const CODIGOS = [
  "archivo_grande", "archivo_no_encontrado", "archivo_usado", "archivos_invalidos", "comentario_largo",
  "comentario_obligatorio", "demasiados_archivos", "estado_invalido", "fechas_invalidas", "fechas_superpuestas",
  "inasistencia_no_encontrada", "motivo_invalido", "motivo_largo", "motivo_obligatorio", "no_autorizado",
  "no_resolves_la_tuya", "persona_invalida", "transicion_invalida",
];
for (const c of CODIGOS) {
  const t = ERRORES_INASISTENCIAS[c];
  check(typeof t === "string" && t.length > 10 && t !== ERROR_GENERICO_INASISTENCIAS, `hay texto propio para ${c}`);
  check(textoDeErrorInasistencia(`P0001: ${c}`) === t, `${c} se traduce desde el mensaje de la base`);
}
check(textoDeErrorInasistencia("algo raro") === ERROR_GENERICO_INASISTENCIAS, "un error desconocido da el texto genérico");
check(MOTIVOS.every((m) => NOMBRE_MOTIVO[m]?.length > 0), "cada motivo tiene nombre");
check(ESTADOS_INASISTENCIA.every((e) => NOMBRE_ESTADO[e]?.length > 0), "cada estado tiene nombre");

// --- archivos ---
const UID = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U3 = "33333333-3333-4333-8333-333333333333";
const ruta = rutaCertificado(UID, U3, "pdf");
check(ruta === `${UID}/${U3}.pdf`, "ruta <quien sube>/<uuid>.<ext>");
check(esRutaCertificado(ruta) && esRutaCertificado(ruta, UID) && !esRutaCertificado(ruta, U2), "la ruta es de la carpeta de quien sube");
check(!esRutaCertificado(`${UID}/${U3}.exe`) && !esRutaCertificado("../x") && !esRutaCertificado(7), "rutas inválidas se rechazan");
const arch = { ruta, nombre: "certificado.pdf", mime: "application/pdf" };
check(validarArchivos([arch], UID).ok, "un archivo bien formado es válido");
check(validarArchivos([], UID).ok, "sin archivos es válido");
check(!validarArchivos([arch], U2).ok, "el archivo de otra carpeta se rechaza");
check(!validarArchivos([{ ...arch, mime: "image/png" }], UID).ok, "mime que no coincide con la extensión se rechaza");
check(!validarArchivos([{ ...arch, extra: 1 }], UID).ok, "claves de más se rechazan");
check(!validarArchivos("hola", UID).ok, "algo que no es lista se rechaza");
const seis = Array.from({ length: MAX_ARCHIVOS + 1 }, (_, i) => ({
  ...arch,
  ruta: rutaCertificado(UID, `00000000-0000-4000-8000-00000000000${i}`, "pdf"),
}));
check(!validarArchivos(seis, UID).ok, "más de 5 archivos se rechaza");
check(!validarArchivos(seis.slice(0, 3), UID, 3).ok, "contando los que ya tiene, más de 5 se rechaza");
check(!validarArchivos([arch, arch], UID).ok, "la misma ruta repetida se rechaza");

// --- push: sin datos personales ---
for (const paraAdmin of [true, false]) {
  const c = armarContenidoPushInasistencia({ id: 42, paraAdmin });
  check(c.body === "Abrí el portal para verlo.", "el cuerpo del push es genérico");
  check(c.title === (paraAdmin ? "Hay un aviso de inasistencia" : "Se actualizó tu inasistencia"), "título del push");
  check(c.url === (paraAdmin ? "/admin/inasistencias/42" : "/mi-jornada/inasistencias/42"), "el push lleva al detalle");
  check(!/enfermedad|certificado|justific/i.test(JSON.stringify(c)), "el push no menciona motivo ni estado");
}
check(armarContenidoPushInasistencia({ id: -1, paraAdmin: true }).url === "/admin/inasistencias", "id inválido lleva a la lista");

// --- registro por persona y mes ---
check(diasEnElMes("2026-12-10", "2026-12-12", "2026-12") === 3, "registro: un aviso dentro del mes cuenta todos sus días");
check(diasEnElMes("2026-11-29", "2026-12-02", "2026-12") === 2, "registro: un aviso que empieza antes cuenta solo los días del mes");
check(diasEnElMes("2026-12-30", "2027-01-03", "2026-12") === 2, "registro: un aviso que termina después cuenta solo los días del mes");
check(diasEnElMes("2026-11-01", "2026-11-30", "2026-12") === 0, "registro: un aviso de otro mes no cuenta");
check(diasEnElMes("2026-12-31", "2026-12-31", "2026-12") === 1, "registro: el último día del mes entra");
check(diasEnElMes("2026-12-10", "2026-12-12", "diciembre") === 0, "registro: un mes mal escrito da 0");
const reg = (o: object) => ({ perfilId: UID, perfilNombre: "Ana", desde: "2026-12-10", hasta: "2026-12-11", estado: "avisada", ...o });
const filasReg = registroDelMes(
  [
    reg({}),
    reg({ desde: "2026-12-14", hasta: "2026-12-14", estado: "justificada" }),
    reg({ desde: "2026-12-15", hasta: "2026-12-16", estado: "no_justificada" }),
    reg({ desde: "2026-12-17", hasta: "2026-12-20", estado: "cancelada" }),
    reg({ perfilId: U2, perfilNombre: "Beto", desde: "2026-11-30", hasta: "2026-12-01", estado: "justificada" }),
    reg({ perfilId: U3, perfilNombre: "Cora", desde: "2026-11-01", hasta: "2026-11-02" }),
  ],
  "2026-12",
);
check(filasReg.length === 2, "registro: una fila por persona con días en el mes (sin quien no tiene)");
const ana = filasReg.find((f) => f.perfilId === UID);
check(ana?.avisados === 2 && ana.justificados === 1 && ana.noJustificados === 2 && ana.total === 5, "registro: cuenta por estado y no cuenta canceladas");
check(filasReg.find((f) => f.perfilId === U2)?.justificados === 1, "registro: reparte el aviso que cruza de mes");
check(filasReg[0].nombre === "Ana" && filasReg[1].nombre === "Beto", "registro: ordenado por nombre");
check(registroDelMes([], "2026-12").length === 0, "registro: sin avisos, sin filas");
check(etiquetaDelMes("2026-12") === "diciembre 2026", "etiqueta del mes");
const meses = mesesParaSelector("2026-12-21", 2, 1);
check(meses.map((m) => m.valor).join() === "2027-01,2026-12,2026-11,2026-10", "meses del selector: el más nuevo primero, cruzando el año");
check(mesesParaSelector("2026-12-21", 0, 0, "2025-01").length === 2, "meses del selector: suma el mes elegido por URL");

// --- campana: qué avisa y a quién (Task 4) ---
{
  const { avisosPropios, limiteResolucion, DIAS_AVISO_RESOLUCION } = await import("../../src/lib/inasistencias/avisos");
  const ahora = new Date("2026-12-21T15:00:00Z");
  const base = { desde: "2026-12-18", hasta: "2026-12-19", resueltaEn: null, certificadoPedidoEn: null, ultimoArchivoEn: null };
  const propios = (filas: Parameters<typeof avisosPropios>[0]) => avisosPropios(filas, ahora);

  check(DIAS_AVISO_RESOLUCION === 7 && limiteResolucion(ahora) === "2026-12-14T15:00:00.000Z", "campana: las resoluciones avisan 7 días");
  check(propios([{ ...base, id: 1, estado: "avisada" }]).length === 0, "campana: una avisada sin certificado pedido no avisa al empleado");
  const justificada = propios([{ ...base, id: 2, estado: "justificada", resueltaEn: "2026-12-20T10:00:00Z" }]);
  check(justificada.length === 1 && justificada[0].tipo === "justificada" && justificada[0].instante === "2026-12-20T10:00:00Z", "campana: resuelta hace poco avisa con su estado y su fecha");
  check(propios([{ ...base, id: 3, estado: "no_justificada", resueltaEn: "2026-12-14T15:00:00Z" }]).length === 1, "campana: a los 7 días justos todavía avisa");
  check(propios([{ ...base, id: 4, estado: "no_justificada", resueltaEn: "2026-12-14T14:59:59Z" }]).length === 0, "campana: pasados los 7 días ya no avisa");
  check(propios([{ ...base, id: 5, estado: "cancelada", resueltaEn: "2026-12-20T10:00:00Z", certificadoPedidoEn: "2026-12-19T10:00:00Z" }]).length === 0, "campana: una cancelada no avisa");
  const pedido = propios([{ ...base, id: 6, estado: "avisada", certificadoPedidoEn: "2026-12-19T10:00:00Z" }]);
  check(pedido.length === 1 && pedido[0].tipo === "certificado" && pedido[0].instante === "2026-12-19T10:00:00Z", "campana: certificado pedido y sin atender avisa");
  check(propios([{ ...base, id: 7, estado: "avisada", certificadoPedidoEn: "2026-12-19T10:00:00Z", ultimoArchivoEn: "2026-12-19T09:00:00Z" }]).length === 1, "campana: un archivo anterior al pedido no lo atiende");
  check(propios([{ ...base, id: 8, estado: "avisada", certificadoPedidoEn: "2026-12-19T10:00:00Z", ultimoArchivoEn: "2026-12-19T11:00:00Z" }]).length === 0, "campana: un archivo posterior al pedido lo atiende");
  const dos = propios([
    { ...base, id: 9, estado: "justificada", resueltaEn: "2026-12-18T10:00:00Z", certificadoPedidoEn: "2026-12-20T10:00:00Z" },
    { ...base, id: 10, estado: "no_justificada", resueltaEn: "2026-12-19T10:00:00Z" },
  ]);
  check(dos.length === 3 && dos.map((a) => `${a.id}:${a.tipo}`).join() === "9:certificado,10:no_justificada,9:justificada", "campana: una fila por cada cosa, la más nueva primero");
  check(!JSON.stringify(dos).includes("motivo") && Object.keys(dos[0]).sort().join() === "desde,hasta,id,instante,tipo", "campana: nada de motivos ni comentarios");
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
