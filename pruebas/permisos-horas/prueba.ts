// Pruebas de las funciones puras de Permisos por horas (sin base ni red). Todo inventado.
import { readFileSync } from "node:fs";
import { register } from "node:module";
import vm from "node:vm";
import type { HorarioDelDia } from "../../src/lib/presencia/tipos";

register(new URL("../presencia/resolver.mjs", import.meta.url));

const { ESTADOS_PERMISO } = await import("../../src/lib/permisos-horas/tipos");
const {
  ERRORES_PERMISOS,
  ERROR_GENERICO_PERMISOS,
  NOMBRE_ESTADO_PERMISO,
  NOMBRE_EVENTO_PERMISO,
  TEXTOS_HORARIO_PERMISO,
  textoDeErrorPermiso,
} = await import("../../src/lib/permisos-horas/textos");
const { normalizarHora, puedeCancelarElDueno, validarPermiso, validarResolucionPermiso } = await import(
  "../../src/lib/permisos-horas/validar"
);
const { ajustarFilas, horarioConPermisos, minutosDePermiso, permisoDeHoy } = await import(
  "../../src/lib/permisos-horas/presencia"
);
const { registroPermisosDelMes } = await import("../../src/lib/permisos-horas/registro");
const { avisosPropiosPermisos } = await import("../../src/lib/permisos-horas/avisos");
const { armarContenidoPushPermiso } = await import("../../src/lib/push/validar");
const { zonedDateTimeToUtc } = await import("../../src/lib/presencia/fechas");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const igual = (a: unknown, b: unknown, m: string) => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  check(x === y, x === y ? m : `${m} (dio ${x}, se esperaba ${y})`);
};

const P = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const HOY = "2026-12-23";
const AYER = "2026-12-22";
const instante = (fecha: string, hora: string) => new Date(zonedDateTimeToUtc(fecha, hora));
const iso = (hora: string, fecha = AYER) => instante(fecha, hora).toISOString();

type Trabaja = Extract<HorarioDelDia, { tipo: "trabaja" }>;
const jornada = (o: Partial<Trabaja> = {}): Trabaja => ({
  tipo: "trabaja",
  entrada: "09:00",
  salida: "17:00",
  tolerancia_llegada_min: 0,
  tolerancia_salida_min: 0,
  almuerzo: null,
  horario_id: 1,
  ...o,
});
const conAlmuerzo = (descontar = true) => jornada({ almuerzo: { desde: "13:00", hasta: "14:00", descontar } });
const t = (desde: string, hasta: string) => ({ desde, hasta });

// --- normalizarHora (foco 5) ---
igual(normalizarHora("10:00:00"), "10:00", "la hora de la base pierde los segundos");
igual(normalizarHora("10:00"), "10:00", "la hora del formulario queda igual");
igual(normalizarHora("00:00"), "00:00", "medianoche es válida");
igual(normalizarHora("23:59:00"), "23:59", "23:59 es válida");
for (const mala of ["25:00", "24:00", "9:5", "9:00", "10:60", "10:00:30", "", "10", "10:00 ", null, 600, undefined]) {
  igual(normalizarHora(mala), null, `hora inválida: ${String(mala)}`);
}

// --- validarPermiso ---
const pedido = (o: object = {}) => ({ fecha: HOY, desde: "10:00", hasta: "12:00", motivo: "tramite", comentario: null, ...o });
const errorDe = (r: { ok: boolean; error?: string }) => (r.ok ? null : (r.error ?? null));
const valida = (o: object = {}, horario?: HorarioDelDia | null) => validarPermiso(pedido(o) as never, HOY, horario);

const bueno = valida({ desde: "10:00:00", comentario: "  Turno   en el banco " });
igual(bueno.ok && bueno.datos, { fecha: HOY, desde: "10:00", hasta: "12:00", motivo: "tramite", comentario: "Turno en el banco" }, "normaliza horas y comentario");
check(valida({ fecha: "2026-11-23" }).ok, "30 días atrás es válido");
igual(errorDe(valida({ fecha: "2026-11-22" })), ERRORES_PERMISOS.fecha_invalida, "31 días atrás se rechaza");
check(valida({ fecha: "2027-12-23" }).ok, "hoy + 365 es válido");
check(!valida({ fecha: "2027-12-24" }).ok, "hoy + 366 se rechaza");
check(!valida({ fecha: "2026-02-30" }).ok && !valida({ fecha: "23/12/2026" }).ok, "fechas inexistentes o mal escritas");
check(valida({ desde: "10:00", hasta: "10:15" }).ok, "15 minutos es válido");
igual(errorDe(valida({ desde: "10:00", hasta: "10:14" })), ERRORES_PERMISOS.horas_invalidas, "14 minutos se rechaza");
check(!valida({ desde: "12:00", hasta: "10:00" }).ok, "hasta anterior a desde se rechaza");
igual(errorDe(valida({ desde: "25:00" })), ERRORES_PERMISOS.horas_invalidas, "25:00 se rechaza");
igual(errorDe(valida({ hasta: "9:5" })), ERRORES_PERMISOS.horas_invalidas, "9:5 se rechaza");
igual(errorDe(valida({ motivo: "vacaciones" })), ERRORES_PERMISOS.motivo_invalido, "motivo fuera de la lista");
igual(errorDe(valida({ motivo: "otro", comentario: " ab " })), ERRORES_PERMISOS.comentario_obligatorio, '"otro" pide comentario');
igual(errorDe(valida({ comentario: "a".repeat(501) })), ERRORES_PERMISOS.comentario_largo, "comentario de 501");
check(valida({ comentario: "a".repeat(500) }).ok, "comentario de 500 es válido");

// Contra el horario del día.
const NO_TRABAJA = "Ese día no trabajás: no hace falta pedir permiso.";
const FUERA = "Ese horario está fuera de tu jornada (de 9:00 a 17:00).";
const TODA = "Ese permiso cubre toda tu jornada. Si no vas a venir, usá “Avisar una inasistencia”.";
check(TEXTOS_HORARIO_PERMISO.noTrabaja === NO_TRABAJA && TEXTOS_HORARIO_PERMISO.todaLaJornada === TODA, "textos fijos del horario");
igual(errorDe(valida({}, { tipo: "libre" })), NO_TRABAJA, "día libre");
igual(errorDe(valida({}, { tipo: "feriado" })), NO_TRABAJA, "feriado");
igual(errorDe(valida({ desde: "08:45" }, jornada())), FUERA, "empieza antes de la entrada");
igual(errorDe(valida({ desde: "16:00", hasta: "17:15" }, jornada())), FUERA, "termina después de la salida");
igual(errorDe(valida({ desde: "09:00", hasta: "17:00" }, jornada())), TODA, "toda la jornada");
check(valida({ desde: "09:00", hasta: "16:45" }, jornada()).ok, "casi toda la jornada se acepta");
check(valida({ desde: "09:00", hasta: "11:00" }, jornada()).ok, "al principio de la jornada");
check(valida({ desde: "15:00", hasta: "17:00" }, jornada()).ok, "al final de la jornada");
check(valida({ desde: "01:00", hasta: "02:00" }, null).ok && valida({ desde: "01:00", hasta: "02:00" }).ok, "sin horario no se controla");

// --- validarResolucionPermiso ---
check(validarResolucionPermiso({ estado: "aprobado", motivo: "" }).ok, "aprobar sin motivo es válido");
igual(errorDe(validarResolucionPermiso({ estado: "rechazado", motivo: " " })), ERRORES_PERMISOS.motivo_obligatorio, "rechazar exige motivo");
check(!validarResolucionPermiso({ estado: "aprobado", motivo: "", esCambio: true }).ok, "cambiar la decisión exige motivo");
igual(errorDe(validarResolucionPermiso({ estado: "cancelado", motivo: "x" })), ERRORES_PERMISOS.estado_invalido, "no se resuelve como cancelado");
check(!validarResolucionPermiso({ estado: "aprobado", motivo: "a".repeat(501) }).ok, "motivo de 501");
const res = validarResolucionPermiso({ estado: "rechazado", motivo: "  Falta   el turno " });
igual(res.ok && res.datos, { estado: "rechazado", motivo: "Falta el turno" }, "limpia el motivo");

// --- cancelar lo propio (foco 4) ---
const propio = (estado: string) => ({ estado, fecha: HOY, desde: "10:00" }) as never;
check(puedeCancelarElDueno(propio("pendiente"), instante(HOY, "18:00")), "pendiente se cancela siempre");
check(puedeCancelarElDueno(propio("aprobado"), instante(HOY, "09:59")), "aprobado antes de empezar");
check(!puedeCancelarElDueno(propio("aprobado"), instante(HOY, "10:00")), "aprobado a la hora de inicio ya no");
check(!puedeCancelarElDueno(propio("rechazado"), instante(AYER, "08:00")), "rechazado no");
check(!puedeCancelarElDueno(propio("cancelado"), instante(AYER, "08:00")), "cancelado no");

// --- minutosDePermiso ---
igual(minutosDePermiso(jornada(), [t("11:00", "13:00")]), 120, "dos horas");
igual(minutosDePermiso(conAlmuerzo(), [t("12:00", "15:00")]), 120, "foco 1: sobre el almuerzo descontado resta 2 h, no 3");
igual(minutosDePermiso(conAlmuerzo(false), [t("12:00", "15:00")]), 180, "almuerzo sin descontar: 3 h");
igual(minutosDePermiso(jornada(), [t("09:00", "10:00"), t("15:00", "17:00")]), 180, "dos en el día");
igual(minutosDePermiso(jornada(), [t("10:00", "12:00"), t("11:00", "13:00")]), 180, "no cuenta dos veces");
igual(minutosDePermiso(jornada(), [t("08:00", "10:00"), t("16:00", "19:00")]), 120, "solo lo que cae dentro de la jornada");
igual(minutosDePermiso(jornada(), [t("18:00", "19:00")]), 0, "fuera de la jornada");
igual(minutosDePermiso(null, [t("10:00", "12:00")]), 0, "sin horario");
igual(minutosDePermiso({ tipo: "libre" }, [t("10:00", "12:00")]), 0, "día libre");

// --- horarioConPermisos ---
const ventana = (h: HorarioDelDia | null) => (h?.tipo === "trabaja" ? `${h.entrada}-${h.salida}` : h?.tipo);
igual(ventana(horarioConPermisos(jornada(), [t("09:00", "11:00")])), "11:00-17:00", "al inicio corre la entrada");
igual(ventana(horarioConPermisos(jornada(), [t("11:00", "13:00")])), "09:00-17:00", "al medio no cambia la ventana");
igual(ventana(horarioConPermisos(jornada(), [t("15:00", "17:00")])), "09:00-15:00", "al final adelanta la salida");
const tol = jornada({ tolerancia_llegada_min: 10, tolerancia_salida_min: 10 });
igual(ventana(horarioConPermisos(tol, [t("09:10", "11:00")])), "11:00-17:00", "empieza en entrada + tolerancia");
igual(ventana(horarioConPermisos(tol, [t("09:11", "11:00")])), "09:00-17:00", "un minuto más tarde no");
igual(ventana(horarioConPermisos(tol, [t("15:00", "16:50")])), "09:00-15:00", "termina en salida − tolerancia");
igual(ventana(horarioConPermisos(tol, [t("15:00", "16:49")])), "09:00-17:00", "un minuto antes no");
igual(ventana(horarioConPermisos(jornada(), [t("10:00", "11:00"), t("09:00", "10:00")])), "11:00-17:00", "tramos pegados se unen");
igual(ventana(horarioConPermisos(jornada(), [t("09:00", "10:00"), t("16:00", "17:00")])), "10:00-16:00", "uno en cada punta");
igual(ventana(horarioConPermisos(tol, [t("09:00", "16:55")])), "16:55-17:00", "casi todo desde la entrada: queda el final");
igual(ventana(horarioConPermisos(tol, [t("09:05", "17:00")])), "09:00-09:05", "casi todo hasta la salida: queda el principio");
check(horarioConPermisos(null, [t("10:00", "12:00")]) === null, "sin horario");
igual(ventana(horarioConPermisos({ tipo: "feriado" }, [t("10:00", "12:00")])), "feriado", "feriado");

// --- ajustarFilas ---
type Fila = {
  perfil_id: string;
  fecha: string;
  minutos_total: number;
  minutos_esperados: number;
  primera_vista: string | null;
  ultima_vista: string | null;
  estado: "a_tiempo" | "ausente" | "llegada_tarde" | "incompleto" | "salida_anticipada" | "en_curso" | "feriado" | "libre" | "sin_horario";
  cumplimiento_pct: number | null;
  nombre: string;
};
const fila = (o: Partial<Fila> = {}): Fila => ({
  perfil_id: P,
  fecha: AYER,
  minutos_total: 360,
  minutos_esperados: 480,
  primera_vista: iso("09:00"),
  ultima_vista: iso("17:00"),
  estado: "incompleto",
  cumplimiento_pct: 75,
  nombre: "Ana",
  ...o,
});
const contexto = (tramos: { desde: string; hasta: string }[], horario: HorarioDelDia | null = jornada(), fecha = AYER) => ({
  permisos: tramos.map((x) => ({ perfil_id: P, fecha, ...x })),
  horarios: { [`${P}|${fecha}`]: horario },
});
const AHORA = instante(HOY, "20:00");
const ajustar = (f: Fila, tramos: { desde: string; hasta: string }[], horario?: HorarioDelDia | null) =>
  ajustarFilas([f], contexto(tramos, horario === undefined ? jornada() : horario), AHORA)[0];
const resumen = (r: { minutos_esperados: number; cumplimiento_pct: number | null; estado: string }) => [
  r.minutos_esperados,
  r.cumplimiento_pct,
  r.estado,
];
const MEDIO = [t("11:00", "13:00")];

// La tabla de la sección 2 de la spec (jornada de 8 h, permiso de 2).
igual(resumen(ajustar(fila(), MEDIO)), [360, 100, "a_tiempo"], "salió 2 h y trabajó 6");
igual(resumen(ajustar(fila({ primera_vista: iso("11:00"), estado: "llegada_tarde" }), [t("09:00", "11:00")])), [360, 100, "a_tiempo"], "entró 2 h más tarde: no es llegada tarde");
igual(resumen(ajustar(fila({ minutos_total: 300 }), MEDIO)), [360, 83, "incompleto"], "salió 3 h y trabajó 5");
igual(resumen(ajustar(fila({ minutos_total: 420 }), MEDIO)), [420, 100, "a_tiempo"], "volvió antes y trabajó 7");
igual(resumen(ajustar(fila({ minutos_total: 480 }), MEDIO)), [480, 100, "a_tiempo"], "foco 2: no usó el permiso, exigido 8 h sin horas a favor");
igual(
  resumen(ajustar(fila({ minutos_total: 0, primera_vista: null, ultima_vista: null, estado: "ausente", cumplimiento_pct: 0 }), MEDIO)),
  [360, 0, "ausente"],
  "nunca se conectó",
);

// Al inicio, al medio y al final; dos en un día.
igual(resumen(ajustar(fila({ ultima_vista: iso("15:00"), estado: "salida_anticipada" }), [t("15:00", "17:00")])), [360, 100, "a_tiempo"], "permiso al final: no es salida anticipada");
igual(resumen(ajustar(fila({ primera_vista: iso("11:30"), estado: "llegada_tarde" }), [t("09:00", "11:00")])), [360, 100, "llegada_tarde"], "llegó después de la entrada corrida");
igual(resumen(ajustar(fila({ primera_vista: iso("10:00"), ultima_vista: iso("16:00") }), [t("09:00", "10:00"), t("16:00", "17:00")])), [360, 100, "a_tiempo"], "dos en el mismo día");
const marcada = ajustar(fila(), [t("14:00", "15:00"), t("11:00", "12:00")]);
igual([marcada.permisos, marcada.minutos_permiso, marcada.nombre], [[t("11:00", "12:00"), t("14:00", "15:00")], 120, "Ana"], "marca los tramos ordenados y conserva el resto");

// Horario cambiado después de aprobar: solo cuenta lo que cae adentro.
igual(resumen(ajustar(fila({ minutos_total: 420 }), [t("16:00", "18:00")], jornada())), [420, 100, "a_tiempo"], "horario cambiado: resta solo la hora de adentro");
const tapado = ajustar(fila({ minutos_total: 0, minutos_esperados: 120, estado: "ausente" }), [t("09:00", "12:00")], jornada({ salida: "11:00" }));
igual(resumen(tapado), [0, null, "justificada"], "horario cambiado: el permiso tapa todo, sale como justificada");

// Sin cambios: la misma fila, sin claves nuevas.
const intacta = (f: Fila, ctx: Parameters<typeof ajustarFilas>[1], m: string) =>
  igual(ajustarFilas([f], ctx, AHORA)[0], f, m);
intacta(fila(), { permisos: [], horarios: {} }, "sin permisos queda igual, campo por campo");
intacta(fila({ perfil_id: P2 }), contexto(MEDIO), "el permiso de otra persona no cuenta");
intacta(fila({ fecha: "2026-12-21" }), contexto(MEDIO), "el permiso de otro día no cuenta");
intacta(fila(), contexto(MEDIO, null), "sin horario no se toca");
intacta(fila(), { permisos: contexto(MEDIO).permisos, horarios: {} }, "horario que no vino no se toca");
for (const estado of ["feriado", "libre", "sin_horario"] as const) {
  intacta(fila({ estado, minutos_esperados: 0, cumplimiento_pct: null }), contexto(MEDIO), `${estado} no se toca`);
}
intacta(fila(), contexto([t("18:00", "19:00")]), "un permiso fuera de la jornada no toca nada");
const original = fila();
ajustar(original, MEDIO);
igual(original, fila(), "no modifica la fila original");

// Hoy sin terminar.
const hoyFila = (o: Partial<Fila> = {}) =>
  fila({ fecha: HOY, minutos_total: 0, primera_vista: null, ultima_vista: null, estado: "ausente", cumplimiento_pct: null, ...o });
const deHoy = (f: Fila, hora: string, horario = jornada()) =>
  ajustarFilas([f], contexto([t("09:00", "11:00")], horario, HOY), instante(HOY, hora))[0];
igual(resumen(deHoy(hoyFila(), "11:14")), [360, null, "en_curso"], "hoy: ausente antes de entrada corrida + 15 pasa a en curso");
igual(deHoy(hoyFila(), "11:15").estado, "ausente", "hoy: a los 15 minutos es ausente");
const t30 = jornada({ tolerancia_llegada_min: 30 });
igual(deHoy(hoyFila(), "11:29", t30).estado, "en_curso", "hoy: con tolerancia 30 el margen es 30");
igual(deHoy(hoyFila(), "11:30", t30).estado, "ausente", "hoy: pasado el margen de tolerancia");
const llego = (hora: string) => hoyFila({ minutos_total: 20, primera_vista: iso(hora, HOY), ultima_vista: iso("12:00", HOY), estado: "llegada_tarde" });
igual(resumen(deHoy(llego("11:00"), "12:00")), [360, null, "en_curso"], "hoy: la llegada tarde que ya no lo es pasa a en curso");
igual(deHoy(llego("11:20"), "12:00").estado, "llegada_tarde", "hoy: sigue tarde respecto de la entrada corrida");
igual(deHoy(hoyFila({ estado: "en_curso", minutos_total: 30 }), "12:00").estado, "en_curso", "hoy: en curso sigue en curso");

// --- permisoDeHoy ---
const delDia = [
  { perfil_id: P, fecha: HOY, ...t("10:00", "12:00") },
  { perfil_id: P, fecha: HOY, ...t("15:00", "16:00") },
  { perfil_id: P, fecha: AYER, ...t("08:00", "23:00") },
  { perfil_id: P2, fecha: HOY, ...t("08:00", "23:00") },
];
const a = (hora: string) => permisoDeHoy(P, delDia, instante(HOY, hora));
const fin = (hora: string) => zonedDateTimeToUtc(HOY, hora);
igual(a("09:59"), null, "antes: nada");
igual(a("10:00"), { hasta: "12:00", en_curso: true, fin_ms: fin("12:00") }, "en el minuto de inicio ya está en curso");
igual(a("11:00"), { hasta: "12:00", en_curso: true, fin_ms: fin("12:00") }, "durante");
igual(a("12:00"), { hasta: "12:00", en_curso: false, fin_ms: fin("12:00") }, "en el minuto de fin ya terminó");
igual(a("14:00"), { hasta: "12:00", en_curso: false, fin_ms: fin("12:00") }, "después: el último terminado");
igual(a("15:30"), { hasta: "16:00", en_curso: true, fin_ms: fin("16:00") }, "el segundo en curso");
igual(a("20:00"), { hasta: "16:00", en_curso: false, fin_ms: fin("16:00") }, "al final del día, el último");
const pegados = [{ perfil_id: P, fecha: HOY, ...t("10:00", "11:00") }, { perfil_id: P, fecha: HOY, ...t("11:00", "12:00") }];
igual(permisoDeHoy(P, pegados, instante(HOY, "10:30"))?.hasta, "12:00", "tramos pegados: hasta el final de todos");

// --- textos: uno por cada código que levanta la migración ---
const sql = readFileSync(new URL("../../supabase/migrations/20261229120000_permisos_horas.sql", import.meta.url), "utf8");
const codigos = [...new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]))];
check(codigos.length >= 20 && codigos.includes("permiso_superpuesto") && codigos.includes("fecha_invalida"), "se leen los códigos de la migración");
for (const c of codigos) {
  const texto = ERRORES_PERMISOS[c];
  check(typeof texto === "string" && texto.length > 10 && texto !== ERROR_GENERICO_PERMISOS, `hay texto propio para ${c}`);
  igual(textoDeErrorPermiso(`P0001: ${c}`), texto, `${c} se traduce`);
}
igual(textoDeErrorPermiso("algo raro"), ERROR_GENERICO_PERMISOS, "desconocido da el genérico");
check(ESTADOS_PERMISO.every((e) => NOMBRE_ESTADO_PERMISO[e]?.length > 0), "cada estado tiene nombre");
check(["pedido", "comprobante_agregado", "comprobante_pedido", "aprobado", "rechazado", "cancelado"].every((e) => (NOMBRE_EVENTO_PERMISO as Record<string, string>)[e]?.length > 0), "cada evento tiene nombre");

// --- registro por mes ---
const reg = (o: object = {}) => ({ perfilId: P, perfilNombre: "Beto", fecha: "2026-12-10", desde: "10:00", hasta: "12:00", estado: "aprobado", ...o });
const filas = registroPermisosDelMes(
  [
    reg(),
    reg({ fecha: "2026-12-31", desde: "09:00", hasta: "10:30" }),
    reg({ estado: "pendiente" }),
    reg({ estado: "rechazado" }),
    reg({ estado: "cancelado" }),
    reg({ fecha: "2026-11-30" }),
    reg({ perfilId: P2, perfilNombre: "Ana", estado: "pendiente" }),
  ] as never,
  "2026-12",
);
igual(
  filas,
  [
    { perfilId: P2, nombre: "Ana", aprobados: 0, minutos: 0, pendientes: 1, rechazados: 0 },
    { perfilId: P, nombre: "Beto", aprobados: 2, minutos: 210, pendientes: 1, rechazados: 1 },
  ],
  "registro: solo los aprobados suman horas, sin cancelados ni otro mes, por nombre",
);
igual(registroPermisosDelMes([reg()] as never, "diciembre"), [], "registro: mes mal escrito");

// --- campana ---
const ahora = instante(HOY, "12:00");
const base = { fecha: AYER, resueltoEn: null, comprobantePedidoEn: null };
const avisos = avisosPropiosPermisos(
  [
    { ...base, id: 1, estado: "aprobado", resueltoEn: "2026-12-20T10:00:00Z" },
    { ...base, id: 2, estado: "rechazado", resueltoEn: "2026-12-01T10:00:00Z" },
    { ...base, id: 3, estado: "pendiente", comprobantePedidoEn: "2026-12-21T10:00:00Z" },
    { ...base, id: 4, estado: "cancelado", resueltoEn: "2026-12-22T10:00:00Z", comprobantePedidoEn: "2026-12-22T10:00:00Z" },
    { ...base, id: 5, estado: "pendiente" },
  ],
  ahora,
);
igual(
  avisos,
  [
    { id: 3, tipo: "comprobante", instante: "2026-12-21T10:00:00Z", fecha: AYER },
    { id: 1, tipo: "aprobado", instante: "2026-12-20T10:00:00Z", fecha: AYER },
  ],
  "campana: resueltos hace poco y comprobantes pedidos, sin motivos ni horario",
);

// --- push: sin datos personales y con destino que sw.js acepta ---
const manejadores: Record<string, (e: unknown) => void> = {};
const destinos: string[] = [];
vm.runInNewContext(readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8"), {
  self: {
    location: { origin: "https://portal.ejemplo" },
    addEventListener: (tipo: string, m: (e: unknown) => void) => (manejadores[tipo] = m),
    registration: {
      showNotification: (_: string, o: { data: { url: string } }) => {
        destinos.push(o.data.url);
        return Promise.resolve();
      },
    },
  },
});
for (const paraAdmin of [true, false]) {
  const c = armarContenidoPushPermiso({ id: 42, paraAdmin });
  igual(c.title, paraAdmin ? "Hay un pedido de permiso" : "Se actualizó tu permiso", "título del push");
  igual(c.body, "Abrí el portal para verlo.", "cuerpo genérico");
  igual(c.url, paraAdmin ? "/admin/inasistencias/permiso/42" : "/mi-jornada/inasistencias/permiso/42", "destino");
  igual(c.tag, paraAdmin ? "per-adm-42" : "per-usr-42", "tag");
  check(!/aprobad|rechazad|tr[aá]mite|\d\d:\d\d/i.test(JSON.stringify(c)), "sin estado, motivo ni horario");
  for (const aviso of [c, armarContenidoPushPermiso({ id: -1, paraAdmin })]) {
    manejadores.push({ data: { json: () => aviso }, waitUntil: () => {} });
    igual(destinos.pop(), aviso.url, `sw.js abre ${aviso.url}`);
  }
}

// --- arreglos de la revisión ---
// Almuerzo pegado (jornada 9-17, almuerzo 13-14 descontado: 420 min exigibles).
const lunch = conAlmuerzo();
igual(ventana(horarioConPermisos(lunch, [t("09:00", "13:00")])), "14:00-17:00", "la entrada corrida salta el almuerzo");
igual(ventana(horarioConPermisos(lunch, [t("09:00", "13:30")])), "14:00-17:00", "también si el permiso termina dentro del almuerzo");
igual(ventana(horarioConPermisos(lunch, [t("14:00", "17:00")])), "09:00-13:00", "la salida corrida salta el almuerzo");
igual(ventana(horarioConPermisos(lunch, [t("09:00", "13:00"), t("14:00", "15:00")])), "15:00-17:00", "sigue corriendo la entrada al otro lado");
igual(ventana(horarioConPermisos(lunch, [t("14:00", "17:00"), t("12:00", "13:00")])), "09:00-12:00", "sigue corriendo la salida al otro lado");
igual(ventana(horarioConPermisos(conAlmuerzo(false), [t("09:00", "13:00")])), "13:00-17:00", "almuerzo sin descontar: no salta");
const conPausa = (o: Partial<Fila>, tramos: { desde: string; hasta: string }[]) =>
  ajustar(fila({ minutos_esperados: 420, ...o }), tramos, lunch);
igual(resumen(conPausa({ minutos_total: 180, primera_vista: iso("14:00"), estado: "llegada_tarde" }, [t("09:00", "13:00")])), [180, 100, "a_tiempo"], "vuelve 14:00 tras permiso hasta las 13: no es tarde");
igual(resumen(conPausa({ minutos_total: 240, ultima_vista: iso("13:00"), estado: "salida_anticipada" }, [t("14:00", "17:00")])), [240, 100, "a_tiempo"], "se va 13:00 con permiso desde las 14: no es salida anticipada");
const hoyAlmuerzo = ajustarFilas([hoyFila({ minutos_esperados: 420 })], contexto([t("09:00", "13:00")], lunch, HOY), instante(HOY, "13:20"))[0];
igual(hoyAlmuerzo.estado, "en_curso", "hoy 13:20 con permiso hasta las 13: en curso, no ausente");

// Ventana vacía: se conserva el horario original.
igual(ventana(horarioConPermisos(tol, [t("09:00", "12:00"), t("12:05", "17:00")])), "09:00-17:00", "nunca sale una ventana vacía");

// Día cubierto con horas trabajadas.
const CUBIERTO = [t("09:00", "12:00"), t("12:00", "17:00")];
const poco = { minutos_total: 30, primera_vista: iso("10:00"), ultima_vista: iso("10:30") };
igual(resumen(ajustar(fila({ ...poco, estado: "llegada_tarde" }), CUBIERTO)), [30, 100, "a_tiempo"], "día cubierto y trabajó algo: se exige lo trabajado");
igual(resumen(ajustar(fila({ minutos_total: 0, primera_vista: null, ultima_vista: null, estado: "ausente" }), CUBIERTO)), [0, null, "justificada"], "día cubierto sin trabajar: justificada");
const hoyCubierto = ajustarFilas([hoyFila({ ...poco, estado: "llegada_tarde" })], contexto(CUBIERTO, jornada(), HOY), instante(HOY, "10:30"))[0];
igual(resumen(hoyCubierto), [30, null, "en_curso"], "hoy cubierto y conectado: sigue en curso, sin %");

// Toda la jornada y solo el almuerzo.
const ALMUERZO = "Ese horario es el de tu almuerzo: no hace falta pedir permiso.";
const corta = jornada({ salida: "14:00", almuerzo: { desde: "13:00", hasta: "14:00", descontar: true } });
igual(errorDe(valida({ desde: "09:00", hasta: "13:00" }, corta)), TODA, "con el almuerzo al borde también es toda la jornada");
igual(errorDe(valida({ desde: "13:00", hasta: "14:00" }, lunch)), ALMUERZO, "el almuerzo entero");
igual(errorDe(valida({ desde: "13:15", hasta: "13:45" }, lunch)), ALMUERZO, "dentro del almuerzo");
check(valida({ desde: "13:00", hasta: "14:00" }, conAlmuerzo(false)).ok, "almuerzo sin descontar: se puede pedir");
check(valida({ desde: "12:00", hasta: "14:00" }, lunch).ok, "un permiso que solo toca el almuerzo se acepta");

// Cuando carga un admin por otra persona.
const deOtro = (o: object, h: HorarioDelDia) => errorDe(validarPermiso(pedido(o) as never, HOY, h, true));
igual(deOtro({}, { tipo: "libre" }), "Esa persona no trabaja ese día: no hace falta el permiso.", "otro: no trabaja");
igual(deOtro({ desde: "08:00" }, jornada()), "Ese horario está fuera de su jornada (de 9:00 a 17:00).", "otro: fuera de la jornada");
igual(deOtro({ desde: "09:00", hasta: "17:00" }, jornada()), "Ese permiso cubre toda su jornada. Si no va a venir, cargá una inasistencia.", "otro: toda la jornada");
igual(deOtro({ desde: "13:00", hasta: "14:00" }, lunch), "Ese horario es el de su almuerzo: no hace falta el permiso.", "otro: almuerzo");

// --- Pantallas: formato y qué botones se ven ---
const { accionesDelAdmin, comprobantePedidoPendiente, cuandoPermiso, duracionTexto, horarioPermiso } = await import(
  "../../src/lib/permisos-horas/formato"
);

igual(horarioPermiso("10:00", "12:00"), "de 10:00 a 12:00", "horario en texto");
igual(cuandoPermiso("2027-01-11", "10:00", "12:00"), "11/01/2027, de 10:00 a 12:00", "fecha y horario");
igual(duracionTexto(210), "3 h 30 min", "horas y minutos");
igual(duracionTexto(60), "1 h", "hora justa");
igual(duracionTexto(45), "45 min", "solo minutos");
igual(duracionTexto(0), "0 min", "sin minutos");

const enPantalla = (estado: string, comprobantePedidoEn: string | null = null) =>
  ({ estado, fecha: HOY, desde: "10:00", comprobantePedidoEn }) as never;
const antes = instante(HOY, "09:00");
const empezado = instante(HOY, "10:30");

check(comprobantePedidoPendiente(enPantalla("aprobado", iso("10:00"))), "comprobante pedido sin atender");
check(!comprobantePedidoPendiente(enPantalla("pendiente")), "sin pedido no hay nada pendiente");
check(!comprobantePedidoPendiente(enPantalla("cancelado", iso("10:00"))), "en un cancelado el pedido no cuenta");

const delAdmin = (estado: string, propio: boolean, ahora = antes, pedidoEn: string | null = null) =>
  accionesDelAdmin(enPantalla(estado, pedidoEn), propio, ahora);
igual(delAdmin("pendiente", false), ["aprobar", "rechazar", "pedir", "cancelar"], "admin sobre un pendiente ajeno");
igual(delAdmin("aprobado", false, empezado), ["cambiar", "pedir", "cancelar"], "aprobado ajeno ya empezado: igual se cancela");
igual(delAdmin("rechazado", false), ["cambiar", "pedir", "cancelar"], "rechazado ajeno");
igual(delAdmin("pendiente", false, antes, iso("10:00")), ["aprobar", "rechazar", "cancelar"], "con comprobante ya pedido no se repite");
igual(delAdmin("cancelado", false), [], "cancelado: nada");
igual(delAdmin("pendiente", true), ["cancelar"], "el propio pendiente: solo cancelar");
igual(delAdmin("aprobado", true, antes), ["cancelar"], "el propio aprobado sin empezar: cancelar");
igual(delAdmin("aprobado", true, empezado), [], "el propio aprobado ya empezado: nada");
igual(delAdmin("rechazado", true), [], "el propio rechazado: nada");

// --- Presencia y campana (Task 4) ---
register(new URL("./alias.mjs", import.meta.url));
const alertasMod = await import("../../src/lib/presencia/alertas");
const vistaMod = await import("../../src/lib/presencia/vista");
const claves = await import("../../src/lib/novedades/avisos");
const textosMod = await import("../../src/lib/permisos-horas/textos");
const campanaMod = await import("../../src/lib/permisos-horas/campana");
const { superponerFilas } = await import("../../src/lib/inasistencias/dias");
const { resumirPeriodo } = await import("../../src/lib/presencia/resumen-periodo");
const { agregarReportePorPerfil } = await import("../../src/lib/presencia/materializar");
const { filasExport } = await import("../../src/components/presencia/reportes-export");

// Alertas en vivo. Jornada 9 a 17; permiso de 9 a 11.
const sesionHasta = (hora: string) => ({
  started_at: iso("08:50", HOY),
  ended_at: iso(hora, HOY),
  last_heartbeat_at: iso(hora, HOY),
  last_visible_at: iso(hora, HOY),
  active_seconds: 60,
  inactive_seconds: 0,
  ip: null,
  ciudad: null,
  provincia: null,
  pais: null,
  lat: null,
  lng: null,
  fuente: "ninguna" as const,
});
const enVivo = (hora: string, tramo: { desde: string; hasta: string }, o: object = {}) => {
  const ahora = instante(HOY, hora);
  const permiso_hoy = permisoDeHoy(P, [{ perfil_id: P, fecha: HOY, ...tramo }], ahora);
  return { fila: { perfil_id: P, nombre: "Ana", estado: "ausente", horario: jornada(), sesion: null, sesiones: [], permiso_hoy, ...o } as never, ahora };
};
const tipos = (x: ReturnType<typeof enVivo>) => alertasMod.alertasDe([x.fila], x.ahora).map((a) => a.tipo);
const TEMPRANO = t("09:00", "11:00");

igual(tipos(enVivo("10:00", TEMPRANO)), [], "durante el permiso no hay A1");
igual(tipos(enVivo("11:00", TEMPRANO)), [], "justo al terminar no hay A1");
igual(tipos(enVivo("11:14", TEMPRANO)), [], "A1 espera su margen desde el fin del permiso");
igual(tipos(enVivo("11:31", TEMPRANO)), ["A1"], "31 minutos después, A1");

const ida = sesionHasta("10:00");
const conSesion = { estado: "desconectado", sesion: ida, sesiones: [ida] };
const MEDIODIA = t("10:00", "12:00");
igual(tipos(enVivo("11:00", MEDIODIA, conSesion)), [], "durante el permiso no hay A2");
igual(tipos(enVivo("12:00", MEDIODIA, conSesion)), [], "justo al terminar no hay A2");
igual(tipos(enVivo("12:30", MEDIODIA, conSesion)), [], "a los 30 minutos todavía no");
igual(tipos(enVivo("12:31", MEDIODIA, conSesion)), ["A2"], "31 minutos después, A2");
igual(tipos(enVivo("10:00", TEMPRANO, { permiso_hoy: null })), ["A1"], "sin permiso, A1 como siempre");
igual(tipos(enVivo("10:00", TEMPRANO, { aviso_hoy: "no_justificada" })), ["A1"], "el aviso de hoy manda sobre el permiso (A1)");
igual(tipos(enVivo("11:00", MEDIODIA, { ...conSesion, aviso_hoy: "no_justificada" })), ["A2"], "el aviso de hoy manda sobre el permiso (A2)");

// Ausente y lo que se muestra en la lista.
const enCurso = { hasta: "12:00", en_curso: true, fin_ms: 0 };
const terminado = { ...enCurso, en_curso: false };
const viva = (o: object = {}) => ({ estado: "ausente", sesion: null, permiso_hoy: enCurso, ...o }) as never;
check(!vistaMod.cuentaComoAusente(viva()), "con permiso en curso no cuenta como ausente");
check(vistaMod.cuentaComoAusente(viva({ permiso_hoy: terminado })), "terminado el permiso vuelve a contar");
check(vistaMod.cuentaComoAusente(viva({ aviso_hoy: "no_justificada" })), "el aviso de hoy manda: sigue ausente");
igual(vistaMod.permisoQueReemplaza?.(viva()), "12:00", "sin conexión: el permiso reemplaza al estado");
igual(vistaMod.permisoComoMarca?.(viva()), null, "sin conexión no es marca chica");
const conectada = viva({ estado: "conectado", sesion: {} });
igual([vistaMod.permisoQueReemplaza?.(conectada), vistaMod.permisoComoMarca?.(conectada)], [null, "12:00"], "conectada: marca chica");
for (const [o, m] of [
  [{ permiso_hoy: terminado }, "terminado"],
  [{ permiso_hoy: null }, "sin permiso"],
  [{ aviso_hoy: "aviso" }, "con aviso de hoy"],
] as const) {
  igual([vistaMod.permisoQueReemplaza?.(viva(o)), vistaMod.permisoComoMarca?.(viva(o))], [null, null], `${m}: no se muestra`);
}
igual(textosMod.TEXTOS_PERMISOS.dePermisoHasta?.("12:00"), "De permiso hasta las 12:00", "texto en vivo");
igual(textosMod.TEXTOS_PERMISOS.marca?.("10:00", "12:00"), "Permiso 10:00–12:00", "texto de la marca del día");

// Resúmenes con filas ajustadas, y la falta manda.
const dosDias = [fila(), fila({ fecha: "2026-12-21", minutos_total: 480, cumplimiento_pct: 100, estado: "a_tiempo" })];
const ajustadas = superponerFilas(ajustarFilas(dosDias, contexto(MEDIO), AHORA), []);
const periodo = resumirPeriodo(ajustadas as never);
igual([periodo.minutos_total, periodo.minutos_esperados, periodo.cumplimiento_pct], [840, 840, 100], "resumen del período con el exigido del permiso");
const sinUsar = superponerFilas(ajustarFilas([fila({ minutos_total: 480 })], contexto(MEDIO), AHORA), []);
igual(resumirPeriodo(sinUsar as never).minutos_esperados, 480, "no usó el permiso: sin horas a favor en el período");
const [agregado] = agregarReportePorPerfil(ajustadas as never, [{ id: P, nombre: "Ana", usuario: "ana" }]);
igual([agregado.minutos_total, agregado.minutos_esperados, agregado.cumplimiento_pct, agregado.ausentes], [840, 840, 100, 0], "promedios con filas ajustadas");
const falta = [{ perfil_id: P, desde: AYER, hasta: AYER, estado: "justificada" as const }];
const [conFalta] = superponerFilas(ajustarFilas([fila()], contexto(MEDIO), AHORA), falta);
igual([conFalta.estado, conFalta.cumplimiento_pct], ["justificada", null], "falta más permiso: manda la falta");
const tapadoConFalta = superponerFilas(
  ajustarFilas([fila({ minutos_total: 0, minutos_esperados: 120, estado: "ausente" })], contexto([t("09:00", "12:00")], jornada({ salida: "11:00" })), AHORA),
  [{ ...falta[0], estado: "no_justificada" as const }],
);
igual(tapadoConFalta[0].estado, "no_justificada", "día tapado por el permiso y con falta: manda la falta");
igual(superponerFilas(ajustarFilas(dosDias, { permisos: [], horarios: {} }, AHORA), []), dosDias, "sin permisos ni faltas, las mismas filas");

// Exportación.
const paraExportar = (o: object = {}) =>
  filasExport([{ ...fila(), perfil_nombre: "Ana", perfil_usuario: "ana", minutos_activo: 0, minutos_inactivo: 0, ...o } as never])[0];
const exportada = paraExportar({ minutos_permiso: 120 });
igual(Object.keys(exportada).at(-1), "Permiso (minutos)", "la columna nueva va al final");
igual([exportada["Permiso (minutos)"], paraExportar()["Permiso (minutos)"]], [120, 0], "minutos de permiso exportados (0 sin permiso)");

// Campana.
const clave = claves.clavePermisoHoras?.(7, "aprobado", "2026-12-22T13:00:00+00:00");
igual(clave, "inasistencia:permiso-7:aprobado:2026-12-22T13:00:00.000Z", "clave de la campana");
check(claves.esClaveAviso(clave), "la clave pasa el control");
const migracion = readFileSync(new URL("../../supabase/migrations/20261223120000_inasistencias.sql", import.meta.url), "utf8");
const patron = /avisos_leidos_clave_check[\s\S]*?clave ~ '([^']+)'/.exec(migracion)?.[1];
check(Boolean(patron && clave && new RegExp(patron).test(clave)), "la clave pasa el check de la base");

const filasCampana = campanaMod.filasCampanaPermisos;
const sinNada = { pendientesAdmin: 0, propios: [] };
igual(filasCampana?.(sinNada), [], "sin avisos, ninguna fila");
const uno = filasCampana?.({ ...sinNada, pendientesAdmin: 1 })?.[0];
igual([uno?.titulo, uno?.href, uno?.clave], ["1 pedido de permiso por resolver", "/admin/inasistencias", undefined], "una fila para el admin, sin clave");
igual(filasCampana?.({ ...sinNada, pendientesAdmin: 3 })?.[0]?.titulo, "3 pedidos de permiso por resolver", "plural");
const propias = filasCampana?.({
  pendientesAdmin: 0,
  propios: (["aprobado", "rechazado", "comprobante"] as const).map((tipo) => ({ id: 7, tipo, instante: iso("10:00"), fecha: AYER })),
});
igual(
  propias?.map((f: { titulo: string }) => f.titulo),
  ["Tu permiso fue aprobado", "Tu permiso fue rechazado", "Te pidieron el comprobante de tu permiso"],
  "títulos para el dueño",
);
igual(
  [propias?.[0]?.href, propias?.[0]?.detalle, propias?.[0]?.clave],
  ["/mi-jornada/inasistencias/permiso/7", "22/12/2026 · Ver el permiso", claves.clavePermisoHoras?.(7, "aprobado", iso("10:00"))],
  "destino, detalle sin horario y clave",
);

// --- Retoques de la revisión: pedido de comprobante y enlace de toda la jornada ---
const { detallePedidoComprobante, enlaceTodaLaJornada } = await import("../../src/lib/permisos-horas/formato");
const { TEXTOS_HORARIO_PERMISO_OTRO: DE_OTRO } = await import("../../src/lib/permisos-horas/textos");

igual(detallePedidoComprobante("pendiente"), "Subilo para que los administradores puedan resolver el pedido.", "pedido de comprobante sin resolver");
for (const estado of ["aprobado", "rechazado"] as const) {
  igual(detallePedidoComprobante(estado), "Subí la foto o el PDF del comprobante.", `pedido de comprobante ya ${estado}`);
}
const propioEnlace = { href: "/mi-jornada/inasistencias/nueva", texto: "Avisar una inasistencia" };
const adminEnlace = { href: "/admin/inasistencias/nueva", texto: "Cargar inasistencia por otra persona" };
igual(enlaceTodaLaJornada(TEXTOS_HORARIO_PERMISO.todaLaJornada, false), propioEnlace, "toda la jornada: enlace a avisar");
igual(enlaceTodaLaJornada(DE_OTRO.todaLaJornada, true), adminEnlace, "toda la jornada de otro: enlace a cargar");
igual(enlaceTodaLaJornada(ERRORES_PERMISOS.horas_invalidas, false), null, "otro error: sin enlace");
igual(enlaceTodaLaJornada(null, true), null, "sin error: sin enlace");

// --- Arreglos de la revisión de la Task 4 ---
// Con falta ese día, queda exactamente como si no hubiera permiso (spec P8).
const presenciaMod = await import("../../src/lib/permisos-horas/presencia");
const aplicar = presenciaMod.aplicarPermisosYAvisos ?? (() => []);
const ausente = fila({ minutos_total: 0, primera_vista: null, ultima_vista: null, estado: "ausente", cumplimiento_pct: 0 });
const aviso = (estado: "avisada" | "justificada" | "no_justificada" | "cancelada", o: object = {}) => ({
  perfil_id: P,
  desde: AYER,
  hasta: AYER,
  estado,
  ...o,
});
const COBERTURAS = [
  ["parcial", [t("10:00", "12:00")], 360, 120],
  ["toda la jornada", [t("09:00", "17:00")], 0, 480],
] as const;
const mirar = (filas: ReturnType<typeof aplicar>) => {
  const r = filas[0];
  return [r?.estado, r?.minutos_esperados, r?.minutos_permiso, r?.permisos, filas.length ? resumirPeriodo(filas as never) : null];
};
for (const [cobertura, tramos, exigido, minutos] of COBERTURAS) {
  const ctx = contexto([...tramos]);
  for (const estado of ["avisada", "justificada", "no_justificada"] as const) {
    const con = aplicar([ausente], ctx, [aviso(estado)], AHORA);
    const sinPermiso = superponerFilas([ausente], [aviso(estado)]);
    igual(mirar(con), mirar(sinPermiso as never), `falta ${estado}, permiso ${cobertura}: como sin permiso`);
    igual(con, sinPermiso, `falta ${estado}, permiso ${cobertura}: la misma fila, sin marca`);
  }
  for (const [otro, m] of [
    [aviso("cancelada"), "aviso cancelado"],
    [aviso("justificada", { perfil_id: P2 }), "falta de otra persona"],
    [aviso("justificada", { desde: "2026-12-21", hasta: "2026-12-21" }), "falta de otro día"],
  ] as const) {
    const con = aplicar([ausente], ctx, [otro], AHORA);
    const esperado = exigido === 0 ? "justificada" : "ausente";
    igual(mirar(con).slice(0, 4), [esperado, exigido, minutos, tramos], `${m}, permiso ${cobertura}: el permiso vale`);
    igual(
      [resumirPeriodo(con as never).minutos_esperados, resumirPeriodo(con as never).justificadas],
      [exigido, exigido === 0 ? 1 : 0],
      `${m}, permiso ${cobertura}: total del período`,
    );
  }
}

// El permiso que termina en el almuerzo descontado: los plazos corren desde que termina el almuerzo.
const almorzando = (hora: string, tramo: { desde: string; hasta: string }, o: object = {}) =>
  tipos(enVivo(hora, tramo, { horario: conAlmuerzo(), ...o }));
for (const [tramo, m] of [
  [t("09:00", "13:00"), "termina al empezar el almuerzo"],
  [t("09:00", "13:30"), "termina en medio del almuerzo"],
] as const) {
  igual(almorzando("13:45", tramo), [], `${m}: sin A1 dentro del almuerzo`);
  igual(almorzando("14:14", tramo), [], `${m}: el margen corre desde las 14`);
  igual(almorzando("14:15", tramo), ["A1"], `${m}: A1 a las 14:15`);
}
igual(almorzando("14:30", t("10:00", "13:00"), conSesion), [], "A2 también corre desde el fin del almuerzo");
igual(almorzando("14:31", t("10:00", "13:00"), conSesion), ["A2"], "A2 31 minutos después del almuerzo");
igual(almorzando("14:15", t("09:00", "14:00")), ["A1"], "termina al terminar el almuerzo: desde las 14");
igual(tipos(enVivo("13:15", t("09:00", "13:00"), { horario: conAlmuerzo(false) })), ["A1"], "almuerzo sin descontar: desde las 13");
igual(almorzando("13:15", t("09:00", "13:00"), { permiso_hoy: null }), ["A1"], "sin permiso, el almuerzo no cambia las alertas");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
