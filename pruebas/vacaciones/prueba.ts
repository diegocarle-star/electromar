// Pruebas de Vacaciones (sin base ni red). Todo inventado.
import { register } from "node:module";

register(new URL("./resolver.mjs", import.meta.url));

const { anioDeVacaciones, diasCorridos, esTramoCorto, antiguedadTexto } = await import("../../src/lib/vacaciones/calculo");
const { validarPedido, validarAjuste, validarIngreso, validarResolucion } = await import("../../src/lib/vacaciones/validar");
const { ERRORES_VACACIONES, ERROR_GENERICO_VACACIONES, NOMBRE_ESTADO_PEDIDO, textoDeErrorVacaciones } = await import(
  "../../src/lib/vacaciones/textos"
);
const { ESTADOS_PEDIDO } = await import("../../src/lib/vacaciones/tipos");
const { avisosPropiosVacaciones, limiteAvisoVacaciones } = await import("../../src/lib/vacaciones/avisos");
const { claveVacaciones, esClaveAviso } = await import("../../src/lib/novedades/avisos");
const { armarContenidoPushVacaciones } = await import("../../src/lib/push/validar");
const { leerAvisoTimbre } = await import("../../src/lib/tareas/aviso");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const igual = (a: unknown, b: unknown, m: string) => check(JSON.stringify(a) === JSON.stringify(b), `${m} (dio ${JSON.stringify(a)})`);
const errorDe = (r: { ok: boolean; error?: string }) => (r.ok ? null : (r.error ?? null));

// --- cálculo ---
igual(anioDeVacaciones("2027-09-30"), 2026, "el 30/9 es del período anterior");
igual(anioDeVacaciones("2027-10-01"), 2027, "el 1/10 empieza el período");
igual(anioDeVacaciones("2026-12-31"), 2026, "31/12 es del año");
igual(anioDeVacaciones("2027-01-01"), 2026, "1/1 es del período que empezó en octubre");
igual(diasCorridos("2027-01-10", "2027-01-10"), 1, "un solo día cuenta 1");
igual(diasCorridos("2026-12-28", "2027-01-03"), 7, "cruce de año");
igual(diasCorridos("2028-02-28", "2028-03-01"), 3, "cuenta el 29/02/2028");
igual(diasCorridos("2027-01-02", "2027-01-01"), 0, "al revés da 0");
igual(diasCorridos("", "2027-01-01"), 0, "sin fecha da 0");
igual(diasCorridos("2027-02-30", "2027-03-05"), 0, "fecha inexistente da 0");
check(esTramoCorto(6) && !esTramoCorto(7) && esTramoCorto(1) && !esTramoCorto(0), "tramo corto: menos de 7 días (0 no es un tramo)");

igual(antiguedadTexto("2022-01-01", 2026), "5 años", "5 años justos al 31/12");
igual(antiguedadTexto("2021-12-31", 2026), "5 años y 1 día", "un día más de 5 años");
igual(antiguedadTexto("2026-09-01", 2026), "4 meses", "4 meses");
igual(antiguedadTexto("2026-07-01", 2026), "6 meses", "6 meses justos");
igual(antiguedadTexto("2026-07-02", 2026), "5 meses y 30 días", "un día menos de 6 meses");
igual(antiguedadTexto("2025-11-30", 2026), "1 año, 1 mes y 2 días", "años, meses y días");
igual(antiguedadTexto("2026-12-31", 2026), "1 día", "ingresó el 31/12");
igual(antiguedadTexto("2027-01-01", 2026), "sin antigüedad", "ingresa después del 31/12");
igual(antiguedadTexto("2024-02-29", 2026), "2 años, 10 meses y 3 días", "ingreso un 29/02");

// --- validarPedido (hoy = 22/12/2026) ---
const HOY = "2026-12-22";
const pedido = (desde: unknown, hasta: unknown, observaciones?: unknown) => ({ desde, hasta, observaciones });
const propio = { porOtro: false };
const porOtro = { porOtro: true };
const fechas = ERRORES_VACACIONES.fechas_invalidas;
check(validarPedido(pedido(HOY, HOY), HOY, propio).ok, "propio: desde hoy");
igual(errorDe(validarPedido(pedido("2026-12-21", HOY), HOY, propio)), fechas, "propio: ayer no");
check(validarPedido(pedido("2027-12-22", "2027-12-22"), HOY, propio).ok, "propio: hoy + 365");
igual(errorDe(validarPedido(pedido("2027-12-22", "2027-12-23"), HOY, propio)), fechas, "propio: hoy + 366 no");
check(validarPedido(pedido("2026-10-01", "2026-10-07"), HOY, porOtro).ok, "por otro: desde el 1/10 del período en curso");
igual(errorDe(validarPedido(pedido("2026-09-30", "2026-10-07"), HOY, porOtro)), fechas, "por otro: 30/9 no");
check(validarPedido(pedido("2026-10-01", "2026-10-07"), "2027-09-30", porOtro).ok, "por otro: el 30/9 el período sigue siendo el anterior");
igual(errorDe(validarPedido(pedido("2027-09-30", "2027-10-07"), "2027-10-01", porOtro)), fechas, "por otro: el 1/10 cambia el piso");
igual(errorDe(validarPedido(pedido("2027-12-22", "2027-12-23"), HOY, porOtro)), fechas, "por otro: también hasta hoy + 365");
igual(errorDe(validarPedido(pedido("2027-01-05", "2027-01-04"), HOY, propio)), fechas, "hasta anterior a desde");
igual(errorDe(validarPedido(pedido("2027-02-30", "2027-03-02"), HOY, propio)), fechas, "fecha inexistente");
igual(errorDe(validarPedido(pedido(undefined, HOY), HOY, propio)), fechas, "sin fecha");
igual(errorDe(validarPedido(null, HOY, propio)), fechas, "sin datos");
const conObs = validarPedido(pedido(HOY, HOY, "  Viaje\nfamiliar  "), HOY, propio);
igual(conObs.ok ? conObs.datos : null, { desde: HOY, hasta: HOY, observaciones: "Viaje\nfamiliar" }, "recorta como la base");
const sinObs = validarPedido(pedido(HOY, HOY, "   "), HOY, propio);
check(sinObs.ok && sinObs.datos.observaciones === null, "observaciones en blanco quedan en null");
check(validarPedido(pedido(HOY, HOY, "a".repeat(500)), HOY, propio).ok, "500 caracteres entran");
igual(errorDe(validarPedido(pedido(HOY, HOY, "a".repeat(501)), HOY, propio)), ERRORES_VACACIONES.observaciones_largas, "501 no");

// --- validarAjuste ---
const ajuste = (o: object = {}) => ({ anio: 2026, dias: 5, motivo: "Días del año anterior", ...o });
check(validarAjuste(ajuste()).ok, "ajuste común");
check(validarAjuste(ajuste({ dias: -60 })).ok && validarAjuste(ajuste({ dias: 60 })).ok, "bordes -60 y 60");
for (const dias of [0, 61, -61, 1.5, Number.NaN, "5", null]) {
  igual(errorDe(validarAjuste(ajuste({ dias }))), ERRORES_VACACIONES.dias_invalidos, `dias ${String(dias)} no`);
}
for (const anio of [2025, 2026.5, "2026", undefined]) {
  igual(errorDe(validarAjuste(ajuste({ anio }))), ERRORES_VACACIONES.anio_invalido, `anio ${String(anio)} no`);
}
igual(errorDe(validarAjuste(ajuste({ motivo: " ab " }))), ERRORES_VACACIONES.motivo_obligatorio, "motivo de 2 letras no");
check(validarAjuste(ajuste({ motivo: "abc" })).ok, "motivo de 3 letras");
igual(errorDe(validarAjuste(ajuste({ motivo: "a".repeat(501) }))), ERRORES_VACACIONES.motivo_largo, "motivo de 501 no");
igual(errorDe(validarAjuste(null)), ERRORES_VACACIONES.dias_invalidos, "sin datos");

// --- validarIngreso ---
const fecha = ERRORES_VACACIONES.fecha_invalida;
check(validarIngreso("1950-01-01", HOY).ok, "ingreso: 1/1/1950");
igual(errorDe(validarIngreso("1949-12-31", HOY)), fecha, "ingreso: antes de 1950 no");
check(validarIngreso("2027-12-22", HOY).ok, "ingreso: hasta un año adelante");
igual(errorDe(validarIngreso("2027-12-23", HOY)), fecha, "ingreso: un año y un día no");
check(validarIngreso("2029-02-28", "2028-02-29").ok, "ingreso: un año desde el 29/02 termina el 28/02");
igual(errorDe(validarIngreso("2029-03-01", "2028-02-29")), fecha, "ingreso: el 1/3 ya no");
check(validarIngreso("2028-02-29", "2027-03-01").ok, "ingreso: 29/02 dentro del año");
igual(errorDe(validarIngreso("2026-02-30", HOY)), fecha, "ingreso: fecha inexistente");
igual(errorDe(validarIngreso("", HOY)), fecha, "ingreso: vacía");
const ingreso = validarIngreso("2020-03-15", HOY);
check(ingreso.ok && ingreso.datos === "2020-03-15", "ingreso: devuelve la fecha");

// --- validarResolucion ---
const resuelta = validarResolucion({ estado: "aprobada", motivo: "  " });
igual(resuelta.ok ? resuelta.datos : null, { estado: "aprobada", motivo: null }, "aprobar sin motivo");
check(validarResolucion({ estado: "rechazada" }).ok, "rechazar sin motivo: es opcional");
for (const estado of ["pendiente", "cancelada", "", undefined]) {
  igual(errorDe(validarResolucion({ estado, motivo: "x" })), ERRORES_VACACIONES.estado_invalido, `no se resuelve como ${String(estado)}`);
}
igual(errorDe(validarResolucion({ estado: "aprobada", motivo: "a".repeat(501) })), ERRORES_VACACIONES.motivo_largo, "motivo de 501 no");
igual(errorDe(validarResolucion(null)), ERRORES_VACACIONES.estado_invalido, "sin datos");

// --- textos: uno propio por cada código de la base (migración 20261228120000) ---
const CODIGOS = [
  "no_autorizado", "persona_invalida", "sin_fecha_ingreso", "fecha_invalida", "fechas_invalidas", "fechas_superpuestas",
  "saldo_insuficiente", "observaciones_largas", "pedido_no_encontrado", "no_resolves_lo_tuyo", "estado_invalido",
  "transicion_invalida", "motivo_obligatorio", "motivo_largo", "dias_invalidos", "anio_invalido",
];
const { readFileSync } = await import("node:fs");
const migracion = readFileSync(new URL("../../supabase/migrations/20261228120000_vacaciones.sql", import.meta.url), "utf8");
for (const [, codigo] of migracion.matchAll(/raise exception '([a-z_]+)'/g)) {
  if (codigo !== "historial_no_se_modifica") check(CODIGOS.includes(codigo), `la lista incluye el código ${codigo} de la migración`);
}
for (const c of CODIGOS) {
  const t = ERRORES_VACACIONES[c];
  check(typeof t === "string" && t.length > 10 && t !== ERROR_GENERICO_VACACIONES, `hay texto propio para ${c}`);
  igual(textoDeErrorVacaciones(`P0001: ${c}`), t, `${c} se traduce desde el mensaje de la base`);
}
check(new Set(CODIGOS.map((c) => ERRORES_VACACIONES[c])).size === CODIGOS.length, "ningún texto se repite");
igual(textoDeErrorVacaciones("algo raro"), ERROR_GENERICO_VACACIONES, "un error desconocido da el genérico");
check(ESTADOS_PEDIDO.length === 4 && ESTADOS_PEDIDO.every((e) => NOMBRE_ESTADO_PEDIDO[e]?.length > 0), "cada estado tiene nombre");

// --- campana: qué avisa al dueño y con qué clave ---
const AHORA = new Date("2026-12-22T15:00:00Z");
igual(limiteAvisoVacaciones(AHORA), "2026-12-15T15:00:00.000Z", "campana: 7 días");
const fila = (o: object) => ({ id: 1, estado: "aprobada" as const, desde: "2027-01-10", hasta: "2027-01-16", resueltoEn: "2026-12-20T10:00:00Z", cargadoPorOtro: false, ...o });
igual(
  avisosPropiosVacaciones([fila({})], AHORA),
  [{ id: 1, estado: "aprobada", cargada: false, instante: "2026-12-20T10:00:00Z", desde: "2027-01-10", hasta: "2027-01-16" }],
  "campana: aprobada hace poco, sin motivo ni observaciones",
);
check(avisosPropiosVacaciones([fila({ cargadoPorOtro: true })], AHORA)[0]?.cargada === true, "campana: la cargada por un admin se distingue");
igual(avisosPropiosVacaciones([fila({ estado: "pendiente", resueltoEn: null })], AHORA).length, 0, "campana: lo pendiente no avisa");
igual(avisosPropiosVacaciones([fila({ estado: "cancelada", resueltoEn: null })], AHORA).length, 0, "campana: la que canceló el dueño no avisa");
igual(avisosPropiosVacaciones([fila({ estado: "cancelada" })], AHORA).length, 1, "campana: la que canceló un admin avisa");
igual(avisosPropiosVacaciones([fila({ estado: "rechazada", resueltoEn: "2026-12-15T15:00:00Z" })], AHORA).length, 1, "campana: a los 7 días justos todavía");
igual(avisosPropiosVacaciones([fila({ estado: "rechazada", resueltoEn: "2026-12-15T14:59:59Z" })], AHORA).length, 0, "campana: pasados los 7 no");
igual(
  avisosPropiosVacaciones([fila({ id: 1, resueltoEn: "2026-12-19T10:00:00Z" }), fila({ id: 2 })], AHORA).map((a) => a.id),
  [2, 1],
  "campana: la más nueva primero",
);
const clave = claveVacaciones(7, "aprobada", "2026-12-20T10:00:00+00:00");
igual(clave, "vacaciones:7:aprobada:2026-12-20T10:00:00.000Z", "claveVacaciones: id, estado e instante");
check(esClaveAviso(clave), "claveVacaciones cumple el formato de la base");

// --- push y timbre: sin datos ---
for (const paraAdmin of [true, false]) {
  const c = armarContenidoPushVacaciones({ id: 42, paraAdmin });
  igual(c.title, paraAdmin ? "Hay un pedido de vacaciones" : "Se actualizó tu pedido de vacaciones", "título del push");
  igual(c.body, "Abrí el portal para verlo.", "cuerpo genérico");
  igual(c.url, paraAdmin ? "/admin/vacaciones" : "/mi-jornada/vacaciones", "destino sin ids");
  check(!/aprob|rechaz|cancel|\d{4}-\d{2}/.test(c.title + c.body + c.url), "el push no dice estado ni fechas");
}
igual(leerAvisoTimbre({ tipo: "vacaciones", id: 3 }), { tipo: "vacaciones", id: 3 }, "el timbre reconoce vacaciones");

// --- Presencia: superposición ---
const { superponer, superponerFilas, estadoDeCelda, estadoDelAviso } = await import("../../src/lib/inasistencias/dias");
const { agregarReportePorPerfil, filtrarReporte } = await import("../../src/lib/presencia/materializar");
const { resumirPeriodo } = await import("../../src/lib/presencia/resumen-periodo");
const { alertasDe } = await import("../../src/lib/presencia/alertas");
const vista = await import("../../src/lib/presencia/vista");
const { NOMBRE_ESTADO_VISTA } = await import("../../src/lib/presencia/textos");

const P = "p1";
const cubre = (estado: string, perfil = P) => ({ perfil_id: perfil, desde: "2026-12-10", hasta: "2026-12-12", estado: estado as never });
const vac = cubre("vacaciones");
for (const e of ["ausente", "llegada_tarde", "incompleto", "a_tiempo", "en_curso", "salida_anticipada"] as const) {
  igual(superponer(e, P, "2026-12-11", [vac]), "vacaciones", `${e} de vacaciones se ve "vacaciones"`);
}
for (const e of ["feriado", "libre", "sin_horario"] as const) igual(superponer(e, P, "2026-12-11", [vac]), e, `${e} manda`);
igual(superponer("ausente", P, "2026-12-10", [vac]), "vacaciones", "el primer día cuenta");
igual(superponer("ausente", P, "2026-12-12", [vac]), "vacaciones", "el último día cuenta");
igual(superponer("ausente", P, "2026-12-13", [vac]), "ausente", "el día siguiente no");
igual(superponer("ausente", "otra", "2026-12-11", [vac]), "ausente", "las de otra persona no");
igual(superponer("ausente", P, "2026-12-11", [cubre("no_justificada")]), "no_justificada", "solo inasistencia: como siempre");
for (const estado of ["avisada", "justificada", "no_justificada"]) {
  igual(estadoDelAviso(P, "2026-12-11", [cubre(estado), vac]), "vacaciones", `vacaciones ganan sobre ${estado}`);
  igual(estadoDelAviso(P, "2026-12-11", [vac, cubre(estado)]), "vacaciones", `vacaciones ganan sobre ${estado} en cualquier orden`);
}
igual(estadoDeCelda(null, true, P, "2026-12-11", [vac]), "vacaciones", "calendario: día futuro de trabajo");
igual(estadoDeCelda(null, false, P, "2026-12-11", [vac]), null, "calendario: día que no trabaja");

const dia = (fecha: string, estado: string, min: number, pct: number | null) => ({ perfil_id: P, fecha, minutos_total: min, minutos_activo: min, minutos_inactivo: 0, minutos_esperados: 480, primera_vista: null, ultima_vista: null, estado: estado as never, cumplimiento_pct: pct });
const crudas = [dia("2026-12-09", "a_tiempo", 480, 100), dia("2026-12-10", "llegada_tarde", 60, 13), dia("2026-12-11", "ausente", 0, 0)];
const vistas = superponerFilas(crudas, [vac]);
igual(vistas.map((f) => [f.estado, f.cumplimiento_pct]), [["a_tiempo", 100], ["vacaciones", null], ["vacaciones", null]], "sin porcentaje");
igual(crudas[2].cumplimiento_pct, 0, "lo guardado no cambia");
// Una fila de vacaciones que llega con porcentaje (no pasó por superponerFilas):
// igual queda fuera, así que solo la saca la regla de vacaciones.
const conPorcentaje = [...vistas, dia("2026-12-12", "vacaciones", 480, 100)];
const r = resumirPeriodo(conPorcentaje);
igual(
  [r.dias_trabajados, r.tardanzas, r.ausentes, r.justificadas, r.avisadas, r.vacaciones, r.minutos_total, r.minutos_esperados, r.cumplimiento_pct],
  [1, 0, 0, 0, 0, 3, 480, 480, 100],
  "resumen: las vacaciones quedan fuera del promedio y se cuentan aparte",
);
const a = agregarReportePorPerfil(conPorcentaje, [{ id: P, nombre: "P", usuario: "p" }])[0];
igual(
  [a.dias_trabajados, a.tardanzas, a.ausentes, a.justificadas, a.avisadas, a.vacaciones, a.minutos_total, a.minutos_esperados, a.cumplimiento_pct],
  [1, 0, 0, 0, 0, 3, 480, 480, 100],
  "promedios: las vacaciones quedan fuera del promedio y se cuentan aparte",
);
const { TEXTOS_AUSENCIAS_APARTE } = await import("../../src/lib/inasistencias/textos");
igual(TEXTOS_AUSENCIAS_APARTE.linea(0, 0, 2), "Aparte: 2 de vacaciones", "línea Aparte: solo vacaciones");
igual(TEXTOS_AUSENCIAS_APARTE.linea(1, 1, 1), "Aparte: 1 justificada · 1 avisada · 1 de vacaciones", "línea Aparte: las tres");
igual(TEXTOS_AUSENCIAS_APARTE.linea(0, 0), "", "línea Aparte: sin nada, vacía");
const { readFileSync: leerFuente } = await import("node:fs");
const fuente = (ruta: string) => leerFuente(new URL(`../../src/${ruta}`, import.meta.url), "utf8");
for (const [ruta, llamada] of [
  ["components/presencia/promedios-reportes.tsx", "linea(a.justificadas, a.avisadas, a.vacaciones)"],
  ["components/presencia/promedios-reportes.tsx", "a.justificadas + a.avisadas + a.vacaciones > 0"],
  ["components/presencia/tabla-reportes.tsx", "linea(r.justificadas, r.avisadas, r.vacaciones)"],
  ["components/presencia/jornada-historico.tsx", "linea(resumen.justificadas, resumen.avisadas, resumen.vacaciones)"],
]) {
  check(fuente(ruta).includes(llamada), `${ruta} muestra las vacaciones aparte (${llamada})`);
}
// Las pantallas de Presencia piden los días cubiertos (con vacaciones), no solo las inasistencias.
for (const ruta of ["app/(portal)/mi-jornada/page.tsx", "app/(portal)/presencia/acciones.ts", "app/(portal)/presencia/reportes/page.tsx"]) {
  const codigo = fuente(ruta);
  check(codigo.includes("getDiasCubiertos(") && !codigo.includes("getDiasInasistencia"), `${ruta} usa getDiasCubiertos`);
}
igual(filtrarReporte(vistas, { rapido: "ausentes_hoy" }, { hoy: "2026-12-11" }).length, 0, "no es ausente hoy");
igual(filtrarReporte(vistas, { rapido: "tarde_hoy" }, { hoy: "2026-12-10" }).length, 0, "no llegó tarde");

const viva = (estado: string, sesion: object | null) => ({ estado: estado as never, sesion, aviso_hoy: "vacaciones" as never });
igual(vista.avisoQueReemplaza(viva("ausente", null)), "vacaciones", "en vivo: reemplaza a Ausente");
igual(vista.avisoComoMarca(viva("conectado", {})), "vacaciones", "en vivo: conectado, marca chica");
check(!vista.cuentaComoAusente(viva("ausente", null)), "en vivo: no cuenta como ausente");
check(vista.esAvisoDeDia("vacaciones"), "es un día cubierto");
igual(vista.tonoEstadoDia("vacaciones"), "suave", "tono como justificada");
igual(vista.tonoAviso("vacaciones"), "suave", "tono del aviso");
igual(NOMBRE_ESTADO_VISTA.vacaciones, "Vacaciones", "etiqueta");

const horario = { tipo: "trabaja" as const, entrada: "09:00", salida: "17:00", tolerancia_llegada_min: 0, tolerancia_salida_min: 0 };
const sesionVieja = { started_at: "2026-12-11T12:00:00Z", ended_at: null, last_heartbeat_at: "2026-12-11T12:10:00Z" };
const enVivo = (aviso_hoy: unknown) => [{ perfil_id: P, nombre: "P", estado: "desconectado" as const, horario, sesion: null, sesiones: [], aviso_hoy: aviso_hoy as never }];
const conSesion = (aviso_hoy: unknown) => [{ ...enVivo(aviso_hoy)[0], sesion: sesionVieja, sesiones: [sesionVieja] }];
const mediodia = new Date("2026-12-11T15:00:00Z");
check(alertasDe(enVivo(null), mediodia).length > 0 && alertasDe(enVivo("vacaciones"), mediodia).length === 0, "sin alerta A1");
check(alertasDe(conSesion(null), mediodia).length > 0 && alertasDe(conSesion("vacaciones"), mediodia).length === 0, "sin alerta A2");

// =====================================================================
// Lecturas y acciones reales contra una base de mentira (ver resolver.mjs)
// =====================================================================
type Fila = Record<string, unknown>;
type Respuesta = { data: unknown; error: { message: string; code?: string } | null; count?: number };

const base = {
  tablas: {} as Record<string, Fila[]>,
  rpc: {} as Record<string, Fila[] | unknown>,
  fallan: new Map<string, { message: string; code?: string }>(), // "tabla" o "rpc:nombre"
  llamadas: [] as { fn: string; args: Record<string, unknown> }[],
  sesion: null as string | null,
  topeFilas: 1000,
};

function consulta(clave: string, filas: () => Fila[] | unknown) {
  const filtros: ((f: Fila) => boolean)[] = [];
  const orden: [string, boolean][] = [];
  let rango: [number, number] | null = null;
  let soloCuenta = false;
  let una = false;
  const resolver = (): Respuesta => {
    const error = base.fallan.get(clave);
    if (error) return { data: null, error };
    const crudo = filas();
    if (!Array.isArray(crudo)) return { data: crudo, error: null };
    let lista = (crudo as Fila[]).filter((f) => filtros.every((x) => x(f)));
    for (const [col, asc] of [...orden].reverse()) {
      lista = [...lista].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : String(a[col]) > String(b[col]) ? 1 : 0) * (asc ? 1 : -1));
    }
    if (soloCuenta) return { data: null, error: null, count: lista.length };
    if (rango) lista = lista.slice(rango[0], rango[1] + 1);
    lista = lista.slice(0, base.topeFilas); // PostgREST corta cada respuesta
    return { data: una ? (lista[0] ?? null) : lista, error: null };
  };
  const q = {
    select: (_c?: string, o?: { head?: boolean }) => ((soloCuenta = Boolean(o?.head)), q),
    eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), q),
    neq: (c: string, v: unknown) => (filtros.push((f) => f[c] !== v), q),
    in: (c: string, v: unknown[]) => (filtros.push((f) => v.includes(f[c])), q),
    gte: (c: string, v: string) => (filtros.push((f) => f[c] != null && String(f[c]) >= v), q),
    order: (c: string, o?: { ascending?: boolean }) => (orden.push([c, o?.ascending !== false]), q),
    limit: () => q,
    range: (a: number, b: number) => ((rango = [a, b]), q),
    maybeSingle: () => ((una = true), q),
    then: <T>(bien: (r: Respuesta) => T, mal?: (e: unknown) => T) => Promise.resolve(resolver()).then(bien, mal),
  };
  return q;
}

const doble = {
  rutas: [] as string[],
  despues: [] as (() => Promise<void>)[],
  enviados: [] as { payload: string }[],
  cliente: {
    auth: { getClaims: async () => ({ data: { claims: base.sesion ? { sub: base.sesion } : null } }) },
    from: (tabla: string) => consulta(tabla, () => base.tablas[tabla] ?? []),
    rpc: (fn: string, args: Record<string, unknown> = {}) => {
      base.llamadas.push({ fn, args });
      return consulta(`rpc:${fn}`, () => {
        const r = base.rpc[fn];
        return typeof r === "function" ? r(args) : r === undefined ? [] : r;
      });
    },
  },
};
(globalThis as unknown as { __doble: typeof doble }).__doble = doble;

// Los errores que se loguean: solo códigos.
const logueado: string[] = [];
console.error = (...partes: unknown[]) => void logueado.push(partes.map(String).join(" "));

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ANA = "11111111-1111-4111-8111-111111111111";
const BETO = "22222222-2222-4222-8222-222222222222";
const CORA = "33333333-3333-4333-8333-333333333333";
const DIEGO = "55555555-5555-4555-8555-555555555555";
const persona = (id: string, nombre: string, o: Fila = {}) => ({ id, usuario: nombre.toLowerCase(), nombre, rol: "empleado", activo: true, tipo: "interno", debe_cambiar_clave: false, ...o });
const saldo = (perfil_id: string, anio: number, o: Fila = {}) => ({ perfil_id, anio, fecha_ingreso: "2020-01-01", corresponden: 21, trabajados: null, trabajados_a_mano: false, ajustes: 0, aprobados: 0, pendientes: 0, disponible: 21, ...o });
const filaPedido = (id: number, perfil_id: string, o: Fila = {}) => ({ id, perfil_id, anio: 2026, desde: "2027-01-10", hasta: "2027-01-16", dias: 7, observaciones: null, estado: "pendiente", cargado_por: perfil_id, cargado_por_nombre: "X", resuelto_por_nombre: null, resuelto_en: null, motivo_resolucion: null, creado_en: `2026-12-${String(10 + (id % 18)).padStart(2, "0")}T10:00:00Z`, ...o });

function reiniciar(sesion: string | null = ADMIN) {
  base.tablas = {
    perfiles: [persona(ADMIN, "Ada", { rol: "admin" }), persona(ANA, "Ana"), persona(BETO, "Beto"), persona(CORA, "Cora")],
    vacaciones_pedidos: [],
    vacaciones_ajustes: [],
    perfil_areas: [],
    push_suscripciones: [],
  };
  base.rpc = {};
  base.fallan = new Map();
  base.llamadas = [];
  base.sesion = sesion;
  base.topeFilas = 1000;
  doble.rutas = [];
  doble.despues = [];
  doble.enviados = [];
  logueado.length = 0;
}
const lanza = async (p: () => Promise<unknown>) => {
  try {
    await p();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
const de = (fn: string) => base.llamadas.filter((l) => l.fn === fn);

const lecturas = await import("../../src/lib/vacaciones");
const { hoyEnZona } = await import("../../src/lib/presencia/fechas");
const { sumarDiasISO } = await import("../../src/lib/presencia/fechas");
const hoyReal = hoyEnZona(new Date());
const periodo = anioDeVacaciones(hoyReal);

// --- getMisVacaciones ---
reiniciar(ANA);
base.rpc.vacaciones_resumen = (args: Record<string, unknown>) => [
  saldo(ANA, Number(args.p_anio), { fecha_ingreso: null, corresponden: null, disponible: null }),
];
base.tablas.vacaciones_pedidos = [filaPedido(1, ANA), filaPedido(2, BETO), filaPedido(3, ANA, { desde: "2027-03-01", hasta: "2027-03-07", estado: "rechazada" })];
base.tablas.vacaciones_ajustes = [
  { id: 1, perfil_id: ANA, anio: periodo, dias: -3, motivo: "Tomó 3", autor_nombre: "Ada", creado_en: "2026-12-01T00:00:00Z" },
  { id: 2, perfil_id: BETO, anio: periodo, dias: 3, motivo: "de Beto", autor_nombre: "Ada", creado_en: "2026-12-01T00:00:00Z" },
];
const mias = await lecturas.getMisVacaciones(ANA);
igual(mias.saldos.map((s) => s.anio), [periodo, periodo + 1].filter((a) => a >= 2026), "mis saldos: período en curso y siguiente");
check(mias.saldos.every((s) => s.corresponden === null && s.disponible === null && s.trabajados === null && s.fechaIngreso === null), "sin fecha de ingreso: null, nunca 0");
check(de("vacaciones_resumen").every((l) => l.args.p_perfil === ANA), "el resumen se pide de la persona, nunca de todos");
igual(mias.pedidos.map((p) => p.id), [3, 1], "solo mis pedidos, por fecha descendente");
igual(mias.ajustes.map((a) => a.dias), [-3], "solo mis ajustes");
for (const clave of ["rpc:vacaciones_resumen", "vacaciones_pedidos", "vacaciones_ajustes"]) {
  base.fallan = new Map([[clave, { message: "detalle privado", code: "XX000" }]]);
  check((await lanza(() => lecturas.getMisVacaciones(ANA))) !== null, `mis vacaciones: si falla ${clave}, lanza`);
}
check(logueado.length > 0 && !logueado.join(" ").includes("detalle privado"), "se loguea el código, no el mensaje");
check((await lanza(() => lecturas.getMisVacaciones("hola"))) !== null, "un id que no es uuid no consulta todo");

// --- getPendientesVacaciones ---
reiniciar();
base.tablas.vacaciones_pedidos = [filaPedido(1, ANA), filaPedido(2, BETO, { estado: "aprobada" })];
base.tablas.perfil_areas = [
  { perfil_id: ANA, area_id: 1 },
  { perfil_id: BETO, area_id: 1 },
  { perfil_id: CORA, area_id: 2 },
  { perfil_id: DIEGO, area_id: 1 },
];
// El resumen trae solo internos activos: Diego (inactivo) no está.
base.tablas.perfiles.push(persona(DIEGO, "Diego", { activo: false }));
base.rpc.vacaciones_resumen = [saldo(ANA, 2026, { pendientes: 7, disponible: -2 }), saldo(BETO, 2026), saldo(CORA, 2026)];
base.rpc.vacaciones_dias = [
  { perfil_id: BETO, desde: "2027-01-16", hasta: "2027-01-20" },
  { perfil_id: CORA, desde: "2027-01-10", hasta: "2027-01-20" },
  { perfil_id: ANA, desde: "2027-01-10", hasta: "2027-01-10" },
  { perfil_id: BETO, desde: "2027-01-17", hasta: "2027-01-20" },
  { perfil_id: DIEGO, desde: "2027-01-10", hasta: "2027-01-20" },
];
base.rpc.inasistencias_dias = [{ perfil_id: ANA, desde: "2027-01-12", hasta: "2027-01-12", estado: "justificada" }];
const [p1] = await lecturas.getPendientesVacaciones();
igual([p1.id, p1.perfilNombre, p1.saldo?.disponible], [1, "Ana", -2], "pendiente con nombre y saldo (negativo tal cual)");
igual(p1.mismasAreas, [{ nombre: "Beto", desde: "2027-01-16", hasta: "2027-01-20" }], "mismas áreas: solo quien está activo, comparte área, pisa esos días y no es la misma persona");
check(p1.cruzaInasistencia === true, "marca el cruce con una inasistencia");
base.rpc.inasistencias_dias = [{ perfil_id: ANA, desde: "2027-01-17", hasta: "2027-01-18", estado: "avisada" }, { perfil_id: BETO, desde: "2027-01-12", hasta: "2027-01-12", estado: "avisada" }];
check((await lecturas.getPendientesVacaciones())[0].cruzaInasistencia === false, "sin cruce: otros días u otra persona");
base.rpc.vacaciones_resumen = [];
check((await lecturas.getPendientesVacaciones())[0].saldo === null, "persona fuera del resumen: saldo null, no 0");
for (const clave of ["vacaciones_pedidos", "perfiles", "perfil_areas", "rpc:vacaciones_resumen", "rpc:vacaciones_dias", "rpc:inasistencias_dias"]) {
  base.fallan = new Map([[clave, { message: "x", code: "XX000" }]]);
  check((await lanza(() => lecturas.getPendientesVacaciones())) !== null, `pendientes: si falla ${clave}, lanza`);
}

// --- más de 1000 filas ---
reiniciar();
base.tablas.vacaciones_pedidos = Array.from({ length: 1201 }, (_, i) => filaPedido(i + 1, ANA, { estado: "aprobada" }));
igual((await lecturas.getHistorialVacaciones()).length, 1201, "el historial lee más de 1000 filas");

// --- historial ---
reiniciar();
base.tablas.vacaciones_pedidos = [filaPedido(1, ANA), filaPedido(2, BETO, { estado: "aprobada", anio: 2027 })];
igual((await lecturas.getHistorialVacaciones()).map((p) => p.perfilNombre).sort(), ["Ana", "Beto"], "historial con nombres");
igual((await lecturas.getHistorialVacaciones({ persona: BETO })).map((p) => p.id), [2], "filtro por persona");
igual((await lecturas.getHistorialVacaciones({ anio: 2027 })).map((p) => p.id), [2], "filtro por año");
igual((await lecturas.getHistorialVacaciones({ estado: "pendiente" })).map((p) => p.id), [1], "filtro por estado");
igual((await lecturas.getHistorialVacaciones({ persona: "x", estado: "otra" as never })).length, 2, "filtros inválidos se ignoran");
base.fallan.set("vacaciones_pedidos", { message: "x" });
check((await lanza(() => lecturas.getHistorialVacaciones())) !== null, "historial: si falla, lanza");

// --- personas y ficha ---
reiniciar();
base.rpc.vacaciones_resumen = (args: Record<string, unknown>) =>
  [saldo(ANA, 2026), saldo(BETO, 2026, { fecha_ingreso: null, corresponden: null, disponible: null }), saldo(CORA, 2026)].filter(
    (s) => args.p_perfil === null || s.perfil_id === args.p_perfil,
  );
const personas = await lecturas.getPersonasVacaciones(2026);
igual(personas.map((p) => p.nombre), ["Beto", "Ana", "Cora"], "primero sin fecha de ingreso, después por nombre");
check(personas[0].saldo.disponible === null, "personas: null sigue siendo null");
const ficha = await lecturas.getPersonaVacaciones(ANA, 2026);
igual([ficha?.nombre, ficha?.saldo?.perfilId], ["Ana", ANA], "ficha de una persona");
igual(await lecturas.getPersonaVacaciones("x", 2026), null, "ficha: id inválido");
igual(await lecturas.getPersonaVacaciones("44444444-4444-4444-8444-444444444444", 2026), null, "ficha: no existe");
base.fallan.set("rpc:vacaciones_resumen", { message: "x" });
check((await lanza(() => lecturas.getPersonasVacaciones(2026))) !== null, "personas: si falla, lanza");
check((await lanza(() => lecturas.getPersonaVacaciones(ANA, 2026))) !== null, "ficha: si falla, lanza");

// --- contador y campana ---
reiniciar();
base.tablas.vacaciones_pedidos = [filaPedido(1, ANA), filaPedido(2, ADMIN), filaPedido(3, BETO, { estado: "aprobada" })];
igual(await lecturas.contarVacacionesPendientes(), 1, "cuenta las pendientes de otros");
base.fallan.set("vacaciones_pedidos", { message: "x" });
igual(await lecturas.contarVacacionesPendientes(), 0, "contador: 0 si falla");
reiniciar(ANA);
base.tablas.vacaciones_pedidos = [filaPedido(1, ANA)];
igual(await lecturas.contarVacacionesPendientes(), 0, "contador: 0 para quien no es admin");
const ahora = new Date("2026-12-22T15:00:00Z");
base.tablas.vacaciones_pedidos = [
  filaPedido(1, ANA, { estado: "aprobada", resuelto_en: "2026-12-20T10:00:00Z", cargado_por: ADMIN }),
  filaPedido(2, BETO, { estado: "aprobada", resuelto_en: "2026-12-20T10:00:00Z" }),
];
const campana = await lecturas.avisosDeVacaciones(ANA, false, ahora);
igual([campana.pendientesAdmin, campana.propios.map((a) => [a.id, a.cargada])], [0, [[1, true]]], "campana del dueño: lo suyo");
base.fallan.set("vacaciones_pedidos", { message: "x" });
igual(await lecturas.avisosDeVacaciones(ANA, false, ahora), { pendientesAdmin: 0, propios: [] }, "campana: si falla, no tira abajo");

// --- getDiasCubiertos ---
reiniciar();
base.rpc.inasistencias_dias = [{ perfil_id: ANA, desde: "2026-12-10", hasta: "2026-12-12", estado: "avisada" }];
base.rpc.vacaciones_dias = [{ perfil_id: ANA, desde: "2026-12-11", hasta: "2026-12-15" }];
const cubiertos = await lecturas.getDiasCubiertos("2026-12-01", "2026-12-31");
igual(cubiertos.map((c) => c.estado).sort(), ["avisada", "vacaciones"], "junta las dos");
igual(estadoDelAviso(ANA, "2026-12-11", cubiertos), "vacaciones", "el mismo día gana vacaciones");
igual(estadoDelAviso(ANA, "2026-12-10", cubiertos), "aviso", "el día solo con inasistencia");
base.fallan.set("rpc:vacaciones_dias", { message: "x" });
igual((await lecturas.getDiasCubiertos("2026-12-01", "2026-12-31")).map((c) => c.estado), ["avisada"], "si fallan las vacaciones, quedan las inasistencias");
base.fallan = new Map([["rpc:inasistencias_dias", { message: "x" }]]);
igual((await lecturas.getDiasCubiertos("2026-12-01", "2026-12-31")).map((c) => c.estado), ["vacaciones"], "y al revés");

// --- acciones ---
const empleado = await import("../../src/app/(portal)/mi-jornada/vacaciones/acciones");
const admin = await import("../../src/app/(portal)/admin/vacaciones/acciones");
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "publica-de-prueba";
process.env.VAPID_PRIVATE_KEY = "privada-de-prueba";
process.env.VAPID_SUBJECT = "mailto:prueba@ejemplo.invalid";

const desde = sumarDiasISO(hoyReal, 30);
const hasta = sumarDiasISO(hoyReal, 36);
type Accion = [string, () => Promise<unknown>];
const deEmpleado: Accion[] = [
  ["pedirVacaciones", () => empleado.pedirVacaciones({ desde, hasta })],
  ["cancelarMisVacaciones", () => empleado.cancelarMisVacaciones(5)],
];
const deAdmin: Accion[] = [
  ["resolverVacaciones", () => admin.resolverVacaciones(5, "aprobada")],
  ["cancelarVacaciones", () => admin.cancelarVacaciones(5, "Se reprograma")],
  ["cargarVacacionesPorOtro", () => admin.cargarVacacionesPorOtro({ perfilId: ANA, desde, hasta })],
  ["guardarIngreso", () => admin.guardarIngreso(ANA, "2020-01-01")],
  ["guardarDiasTrabajados", () => admin.guardarDiasTrabajados(ANA, 2026, 40)],
  ["ajustarVacaciones", () => admin.ajustarVacaciones({ perfilId: ANA, anio: 2026, dias: 2, motivo: "Del año anterior" })],
];
for (const [nombre, accion] of [...deEmpleado, ...deAdmin]) {
  reiniciar(null);
  check((await lanza(accion)) === "REDIRECT /login" && base.llamadas.length === 0, `${nombre}: sin sesión va al login`);
  reiniciar(ADMIN);
  base.tablas.perfiles = [persona(ADMIN, "Ada", { rol: "admin", activo: false })];
  const r = await accion().then((v) => (v as { error?: string }).error, (e: Error) => e.message);
  check((r === ERRORES_VACACIONES.no_autorizado || r === "REDIRECT /") && base.llamadas.length === 0, `${nombre}: inactivo no pasa`);
}
for (const [nombre, accion] of deAdmin) {
  reiniciar(ANA);
  check((await lanza(accion)) === "REDIRECT /" && base.llamadas.length === 0, `${nombre}: quien no es admin no pasa`);
}
const RPC_DE: Record<string, string> = {
  pedirVacaciones: "pedir_vacaciones",
  cancelarMisVacaciones: "cancelar_vacaciones",
  resolverVacaciones: "resolver_vacaciones",
  cancelarVacaciones: "cancelar_vacaciones",
  cargarVacacionesPorOtro: "pedir_vacaciones",
  guardarIngreso: "guardar_ingreso_vacaciones",
  guardarDiasTrabajados: "guardar_dias_trabajados_vacaciones",
  ajustarVacaciones: "ajustar_vacaciones",
};
for (const [nombre, accion] of [...deEmpleado, ...deAdmin]) {
  reiniciar(ADMIN);
  base.tablas.vacaciones_pedidos = [filaPedido(5, ANA)];
  base.fallan.set(`rpc:${RPC_DE[nombre]}`, { message: "P0001: saldo_insuficiente", code: "P0001" });
  const r = (await accion()) as { ok?: boolean; error?: string };
  check(r.error === ERRORES_VACACIONES.saldo_insuficiente && !r.ok, `${nombre}: el error de la base sale traducido`);
  check(doble.despues.length === 0 && doble.rutas.length === 0, `${nombre}: con error no avisa ni refresca`);
  reiniciar(ADMIN);
  base.tablas.vacaciones_pedidos = [filaPedido(5, ANA)];
  base.rpc[RPC_DE[nombre]] = 9;
  const bien = (await accion()) as { ok?: boolean; error?: string };
  check(bien.ok === true && !bien.error && de(RPC_DE[nombre]).length === 1, `${nombre}: camino feliz`);
  check(doble.rutas.includes("/mi-jornada/vacaciones") && doble.rutas.includes("/presencia"), `${nombre}: refresca`);
}

// argumentos que llegan a la base y push
async function correr(sesion: string, accion: () => Promise<unknown>, preparar?: () => void) {
  reiniciar(sesion);
  base.tablas.vacaciones_pedidos = [filaPedido(5, ANA), filaPedido(6, ADMIN)];
  base.rpc.pedir_vacaciones = 9;
  base.rpc.ajustar_vacaciones = 4;
  base.rpc.vacaciones_suscripciones = [{ endpoint: "https://push.ejemplo.invalid/1", p256dh: "a", auth: "b" }];
  preparar?.();
  const r = await accion();
  for (const f of doble.despues) await f();
  return r as { ok?: boolean; id?: number; error?: string };
}
const destinos = () => doble.enviados.map((e) => JSON.parse(e.payload).url);

let r2 = await correr(ANA, () => empleado.pedirVacaciones({ desde, hasta, observaciones: " playa " }));
igual(de("pedir_vacaciones")[0].args, { p_perfil: null, p_desde: desde, p_hasta: hasta, p_observaciones: "playa" }, "pedir: nunca manda un perfil");
igual([r2.id, destinos()], [9, ["/admin/vacaciones"]], "pedir: id y push a los admins");
check(!doble.enviados[0].payload.includes("playa") && !doble.enviados[0].payload.includes(desde), "el push no lleva datos");
await correr(ANA, () => empleado.pedirVacaciones({ desde, hasta, perfilId: BETO } as never));
igual(de("pedir_vacaciones")[0].args.p_perfil, null, "pedir: un perfilId del cliente se ignora");
r2 = await correr(ANA, () => empleado.pedirVacaciones({ desde: sumarDiasISO(hoyReal, -1), hasta }));
check(r2.error === ERRORES_VACACIONES.fechas_invalidas && base.llamadas.length === 0, "pedir: ayer no llega a la base");
await correr(ANA, () => empleado.cancelarMisVacaciones(5));
igual([de("cancelar_vacaciones")[0].args, destinos()], [{ p_id: 5, p_motivo: null }, []], "cancelar lo propio: sin push");
r2 = await correr(ANA, () => empleado.cancelarMisVacaciones(-1));
check(Boolean(r2.error) && base.llamadas.length === 0, "cancelar: id inválido no llega a la base");

await correr(ADMIN, () => admin.resolverVacaciones(5, "rechazada", " Temporada alta "));
igual([de("resolver_vacaciones")[0].args, destinos()], [{ p_id: 5, p_estado: "rechazada", p_motivo: "Temporada alta" }, ["/mi-jornada/vacaciones"]], "resolver: push al dueño");
r2 = await correr(ADMIN, () => admin.resolverVacaciones(5, "cancelada" as never));
check(r2.error === ERRORES_VACACIONES.estado_invalido && base.llamadas.length === 0, "resolver: estado inválido");

await correr(ADMIN, () => admin.cancelarVacaciones(5, "Se reprograma"));
igual(destinos(), ["/mi-jornada/vacaciones"], "cancelar de otro: push al dueño");
r2 = await correr(ADMIN, () => admin.cancelarVacaciones(5, "  "));
check(r2.error === ERRORES_VACACIONES.motivo_obligatorio && de("cancelar_vacaciones").length === 0, "cancelar de otro exige motivo");
await correr(ADMIN, () => admin.cancelarVacaciones(6, ""));
igual([de("cancelar_vacaciones")[0]?.args, destinos()], [{ p_id: 6, p_motivo: null }, []], "admin cancela lo suyo: sin motivo y sin push");
r2 = await correr(ADMIN, () => admin.cancelarVacaciones(77, "x"));
check(r2.error === ERRORES_VACACIONES.pedido_no_encontrado && de("cancelar_vacaciones").length === 0, "cancelar: no existe");

await correr(ADMIN, () => admin.cargarVacacionesPorOtro({ perfilId: ANA, desde, hasta }));
igual([de("pedir_vacaciones")[0].args.p_perfil, destinos()], [ANA, ["/mi-jornada/vacaciones"]], "cargar por otro: push al dueño");
await correr(ADMIN, () => admin.cargarVacacionesPorOtro({ perfilId: ADMIN, desde, hasta }));
igual(destinos(), ["/admin/vacaciones"], "cargar lo propio es un pedido común: push a los admins");
r2 = await correr(ADMIN, () => admin.cargarVacacionesPorOtro({ perfilId: ADMIN, desde: `${periodo}-10-01`, hasta: `${periodo}-10-03` }));
check(hoyReal <= `${periodo}-10-01` || r2.error === ERRORES_VACACIONES.fechas_invalidas, "lo propio no admite fechas pasadas");
r2 = await correr(ADMIN, () => admin.cargarVacacionesPorOtro({ perfilId: "x", desde, hasta }));
check(Boolean(r2.error) && base.llamadas.length === 0, "cargar: perfil inválido");

await correr(ADMIN, () => admin.guardarIngreso(ANA, "2020-05-04"));
igual([de("guardar_ingreso_vacaciones")[0].args, doble.despues.length], [{ p_perfil: ANA, p_fecha: "2020-05-04" }, 0], "ingreso: sin push");
await correr(ADMIN, () => admin.guardarDiasTrabajados(ANA, 2026, null));
igual(de("guardar_dias_trabajados_vacaciones")[0].args, { p_perfil: ANA, p_anio: 2026, p_dias: null }, "días trabajados: null vuelve al cálculo");
for (const dias of [-1, 367, 1.5, undefined]) {
  r2 = await correr(ADMIN, () => admin.guardarDiasTrabajados(ANA, 2026, dias as never));
  check(r2.error === ERRORES_VACACIONES.dias_invalidos && base.llamadas.length === 0, `días trabajados ${String(dias)} no`);
}
r2 = await correr(ADMIN, () => admin.ajustarVacaciones({ perfilId: ANA, anio: 2026, dias: -7, motivo: "Tomó 7" }));
igual([de("ajustar_vacaciones")[0].args, r2.id, doble.despues.length], [{ p_perfil: ANA, p_anio: 2026, p_dias: -7, p_motivo: "Tomó 7" }, 4, 0], "ajuste: id y sin push");
// Un error que la app no conoce puede traer el motivo en el mensaje: al log va solo el código.
r2 = await correr(ADMIN, () => admin.ajustarVacaciones({ perfilId: ANA, anio: 2026, dias: -7, motivo: "Tomó 7" }), () => {
  base.fallan.set("rpc:ajustar_vacaciones", { message: "falló el ajuste: Tomó 7", code: "XX000" });
});
check(r2.error === ERROR_GENERICO_VACACIONES, "un error desconocido sale genérico");
check(logueado.join(" ").includes("XX000") && !logueado.join(" ").includes("Tomó"), "al log va el código y nunca el motivo");

// --- convenio 108/75 (migración 20261231120000) ---
const delConvenio = readFileSync(new URL("../../supabase/migrations/20261231120000_vacaciones_convenio.sql", import.meta.url), "utf8");
for (const [, codigo] of delConvenio.matchAll(/raise exception '([a-z_]+)'/g)) {
  check(textoDeErrorVacaciones(`P0001: ${codigo}`) !== ERROR_GENERICO_VACACIONES, `convenio: hay texto propio para ${codigo}`);
}
reiniciar();
base.rpc.vacaciones_resumen = [saldo(ANA, 2026, { corresponden: 24, disponible: 24, convenio: true, domingos: 3 }), saldo(BETO, 2026)];
const conConvenio = (await lecturas.getPersonasVacaciones(2026)).map((p) => [p.saldo.convenio, p.saldo.domingos, p.saldo.corresponden]);
igual(conConvenio, [[true, 3, 24], [false, 0, 21]], "convenio: la marca y los domingos llegan de la base; sin dato, no está");

const marcar = () => admin.guardarConvenio(ANA, true);
reiniciar(null);
check((await lanza(marcar)) === "REDIRECT /login" && base.llamadas.length === 0, "convenio: sin sesión va al login");
reiniciar(ANA);
check((await lanza(marcar)) === "REDIRECT /" && base.llamadas.length === 0, "convenio: quien no es admin no pasa");
for (const valor of [true, false]) {
  r2 = await correr(ADMIN, () => admin.guardarConvenio(ANA, valor));
  igual([r2, de("guardar_convenio_vacaciones")[0].args, doble.despues.length], [{ ok: true }, { p_perfil: ANA, p_convenio: valor }, 0], `convenio: guarda ${valor}, sin push`);
  check(doble.rutas.includes("/mi-jornada/vacaciones") && doble.rutas.includes("/admin/vacaciones/personas"), "convenio: refresca");
}
for (const valor of [null, undefined, "true", 1]) {
  r2 = await correr(ADMIN, () => admin.guardarConvenio(ANA, valor as never));
  check(r2.error === ERRORES_VACACIONES.convenio_invalido && base.llamadas.length === 0, `convenio: ${JSON.stringify(valor)} no llega a la base`);
}
r2 = await correr(ADMIN, () => admin.guardarConvenio("x", true));
check(Boolean(r2.error) && base.llamadas.length === 0, "convenio: perfil inválido");
r2 = await correr(ADMIN, marcar, () => void base.fallan.set("rpc:guardar_convenio_vacaciones", { message: "P0001: sin_fecha_ingreso", code: "P0001" }));
check(r2.error === ERRORES_VACACIONES.sin_fecha_ingreso && doble.rutas.length === 0, "convenio: el error de la base sale traducido y no refresca");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
