// Pruebas de las funciones puras de Tareas (sin base ni red). Datos inventados.
import {
  completadaTarde,
  completadaTardeVisible,
  esFutura,
  esHoraLocal,
  clasificarVencimientos,
  estaBloqueadaPorPlazo,
  estaHabilitada,
  estaPorVencer,
  estaVencida,
  faltaParaLimite,
  fechaLimiteActual,
  fechaHoraAR,
  fechaHoraLargaAR,
  formatoDuracion,
  HORA,
  MINUTO,
  DIA,
  paraInput,
  retraso,
  type TiemposTarea,
} from "./tiempo";
import { ordenarMisTareas, registroPorPersona, resumenPersonal, situacion } from "./registro";
import { codigoDeError, validarEmpresa, validarMotivo, validarNuevaTarea, validarPlazo } from "./validar";
import { contarMensajesNuevos, ladoDeTarea, mensajesTareaParaChat, tieneMensajeNuevo } from "./mensajes";
import {
  debeSonarAviso,
  debeSonarAvisoHoraExtra,
  esHoraExtraNueva,
  esHoraExtraResuelta,
  esTareaNueva,
  leerAvisoTimbre,
  rutaDeHoraExtraAdmin,
  rutaDeHoraExtraMias,
  rutaDeTareaNueva,
  sonidoEstaSilenciado,
  valorParaGuardarSonido,
} from "./aviso";
import { ERRORES_TAREAS, FILTROS_EMPRESA, NOMBRE_ESTADO, nombreEmpresa, QUIEN_HABILITA, TEXTOS } from "./textos";
import { vistoDelOtroLado } from "./mensajes";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// Plazo fijo de prueba: 25/11/2026 a las 17:30 de Argentina (20:30 UTC).
const VENCE = "2026-11-25T20:30:00.000Z";
const t0 = new Date(VENCE).getTime();
const en = (milis: number) => new Date(t0 + milis);
const abierta = (estado: "pendiente" | "bloqueada" = "pendiente"): TiemposTarea => ({ estado, venceEn: VENCE, completadaEn: null });
const completada = (milisDespues: number): TiemposTarea => ({
  estado: "completada",
  venceEn: VENCE,
  completadaEn: new Date(t0 + milisDespues).toISOString(),
});

// --- vencida ---
check(!estaVencida(abierta(), en(-MINUTO)), "1 min antes: no vencida");
check(!estaVencida(abierta(), en(0)), "a la hora exacta: todavía no vencida");
check(estaVencida(abierta(), en(MINUTO)), "1 min después: vencida");
check(estaVencida(abierta(), en(1)), "1 ms después: vencida");
check(estaVencida(abierta("bloqueada"), en(HORA)), "una bloqueada también vence (el reloj sigue)");
check(!estaVencida(completada(HORA), en(5 * HORA)), "una completada nunca está vencida");
check(!estaVencida({ estado: "anulada", venceEn: VENCE, completadaEn: null }, en(DIA)), "una anulada nunca está vencida");

// --- por vencer (24 h) ---
check(estaPorVencer(abierta(), en(-DIA)), "a 24 h exactas: por vencer");
check(!estaPorVencer(abierta(), en(-DIA - MINUTO)), "a 24 h 1 min: todavía no");
check(estaPorVencer(abierta(), en(-HORA)), "a 1 h: por vencer");
check(estaPorVencer(abierta(), en(0)), "a la hora exacta: por vencer (no vencida)");
check(!estaPorVencer(abierta(), en(MINUTO)), "ya vencida no es 'por vencer'");
check(estaPorVencer(abierta("bloqueada"), en(-HORA)), "una bloqueada también puede estar por vencer");
check(!estaPorVencer(completada(-HORA), en(-2 * HORA)), "una completada no está por vencer");

// --- completada tarde ---
check(retraso(completada(2 * HORA + 10 * MINUTO)) === 2 * HORA + 10 * MINUTO, "retraso = completada − fecha límite");
check(completadaTarde(completada(MINUTO)), "1 min tarde = completada tarde");
check(!completadaTarde(completada(0)), "a la hora exacta = a tiempo");
check(!completadaTarde(completada(-HORA)), "antes = a tiempo");
check(retraso(abierta()) === null, "una abierta no tiene retraso");
const tarde = completada(3 * HORA); // se completó a las 20:30 de Argentina
check(completadaTardeVisible(tarde, en(3 * HORA + DIA - MINUTO)), "el aviso de tarde se ve a las 23 h 59 min de completarse");
check(!completadaTardeVisible(tarde, en(3 * HORA + DIA)), "a las 24 h ya no");
check(completadaTardeVisible(tarde, en(3 * HORA)), "recién completada: se ve");
check(!completadaTardeVisible(completada(-HORA), en(0)), "una completada a tiempo nunca da aviso");
// Si el admin movió el plazo, cuenta el vigente.
const movida: TiemposTarea = { estado: "completada", venceEn: "2026-11-26T20:30:00.000Z", completadaEn: tarde.completadaEn };
check(!completadaTarde(movida), "con el plazo nuevo (vigente), la misma hora de completada es a tiempo");

// --- formato del retraso ---
check(formatoDuracion(30 * 1000) === "1 min", "30 s → 1 min");
check(formatoDuracion(45 * MINUTO) === "45 min", "45 min");
check(formatoDuracion(59 * MINUTO + 59 * 1000) === "59 min", "59 min 59 s → 59 min (redondea hacia abajo)");
check(formatoDuracion(HORA) === "1 h", "60 min → 1 h");
check(formatoDuracion(3 * HORA + 20 * MINUTO) === "3 h 20 min", "3 h 20 min");
check(formatoDuracion(DIA) === "1 día", "24 h → 1 día");
check(formatoDuracion(DIA + 30 * MINUTO) === "1 día", "1 día 0 h 30 min → 1 día (sin minutos)");
check(formatoDuracion(2 * DIA + 4 * HORA) === "2 días 4 h", "2 días 4 h");
check(formatoDuracion(2 * DIA) === "2 días", "2 días 0 h → 2 días");
check(formatoDuracion(-3 * HORA) === "3 h", "negativo: se muestra el valor absoluto");

// --- hora de Argentina y medianoche ---
check(fechaHoraAR("2026-11-25T02:30:00Z") === "24/11 23:30", "02:30 UTC del 25 = 23:30 del 24 en Argentina");
check(fechaHoraAR("2026-11-25T03:00:00Z") === "25/11 00:00", "03:00 UTC = medianoche del 25 (00:00, no 24:00)");
check(fechaHoraAR(VENCE) === "25/11 17:30", "20:30 UTC = 17:30 en Argentina");
check(fechaHoraLargaAR("2027-01-01T02:59:00Z") === "31/12/2026 23:59", "año nuevo en UTC sigue siendo 31/12 en Argentina");
check(paraInput(new Date("2026-11-25T02:59:00Z")) === "2026-11-24T23:59", "valor del campo a las 23:59 de Argentina");
check(paraInput(new Date("2026-11-25T03:00:00Z")) === "2026-11-25T00:00", "valor del campo a la medianoche de Argentina");
check(paraInput(new Date("2026-07-01T15:00:00Z")) === "2026-07-01T12:00", "en invierno también (Argentina no cambia la hora)");

// --- campo datetime-local ---
check(esHoraLocal("2026-11-25T17:30"), "formato válido");
check(!esHoraLocal("2026-02-30T10:00"), "30 de febrero no existe");
check(!esHoraLocal("2026-11-25 17:30"), "sin la T no vale");
check(!esHoraLocal("2026-11-25T24:00"), "24:00 no vale");
const ahora = new Date("2026-11-25T02:59:00Z"); // 23:59 del 24 en Argentina
check(esFutura("2026-11-25T00:00", ahora), "las 00:00 del 25 son futuras a las 23:59 del 24");
check(!esFutura("2026-11-24T23:59", ahora), "el mismo minuto no es futuro");
check(!esFutura("2026-11-24T23:00", ahora), "una hora antes no es futura");

// --- vencidas: bloqueadas por plazo y habilitadas (27/11) ---
const NUEVA = "2026-11-27T21:00:00.000Z"; // la nueva fecha límite: 27/11 18:00 de Argentina
const tN = new Date(NUEVA).getTime();
const habilitadaHasta = (estado: "pendiente" | "bloqueada" = "pendiente"): TiemposTarea => ({ ...abierta(estado), habilitadaHasta: NUEVA });
check(estaBloqueadaPorPlazo(abierta(), en(1)), "vencida y nunca habilitada: bloqueada por plazo");
check(!estaBloqueadaPorPlazo(abierta(), en(0)), "a la hora exacta todavía no se bloquea (igual que la base)");
check(estaBloqueadaPorPlazo(abierta("bloqueada"), en(HORA)), "una en espera que vence también queda bloqueada por plazo");
check(estaHabilitada(habilitadaHasta(), en(HORA)) && !estaBloqueadaPorPlazo(habilitadaHasta(), en(HORA)), "habilitada: dentro de la nueva fecha, no está bloqueada");
check(estaHabilitada(habilitadaHasta(), new Date(tN)), "a la hora exacta de la nueva fecha todavía vale");
check(!estaHabilitada(habilitadaHasta(), new Date(tN + 1)) && estaBloqueadaPorPlazo(habilitadaHasta(), new Date(tN + 1)), "pasada la nueva fecha, se vuelve a bloquear");
check(!estaHabilitada(habilitadaHasta(), en(-HORA)), "antes de vencer no cuenta como habilitada");
check(!estaBloqueadaPorPlazo({ ...completada(HORA), habilitadaHasta: NUEVA }, new Date(tN + DIA)), "una completada nunca está bloqueada");
check(fechaLimiteActual(abierta()) === VENCE && fechaLimiteActual(habilitadaHasta()) === NUEVA, "fecha límite actual: la original o la nueva");
check(faltaParaLimite(habilitadaHasta(), new Date(tN - HORA)) === HORA, "lo que falta se mide contra la nueva fecha");
check(estaPorVencer(habilitadaHasta(), new Date(tN - HORA)), "una habilitada avisa 'por vencer' antes de la nueva fecha");
check(!estaPorVencer(habilitadaHasta(), new Date(tN - DIA - MINUTO)), "pero no antes de las 24 h");
check(!estaPorVencer(habilitadaHasta(), new Date(tN + MINUTO)), "ni después de la nueva fecha");
check(!estaPorVencer(abierta(), en(HORA)), "una bloqueada por plazo no está 'por vencer'");
// El retraso sigue contra la fecha original, aunque la hayan habilitado.
const completadaHabilitada: TiemposTarea = { estado: "completada", venceEn: VENCE, completadaEn: new Date(tN - HORA).toISOString(), habilitadaHasta: NUEVA };
check(retraso(completadaHabilitada) === tN - HORA - t0 && completadaTarde(completadaHabilitada), "completada dentro de la nueva fecha: igual es tarde, contra la original");

// --- situación (qué etiqueta lleva) ---
check(situacion(abierta(), en(HORA)) === "bloqueada_plazo", "situación: vencida sin habilitar → bloqueada por plazo");
check(situacion(abierta("bloqueada"), en(HORA)) === "bloqueada_plazo", "situación: en espera y vencida → bloqueada por plazo");
check(situacion(habilitadaHasta(), en(HORA)) === "habilitada", "situación: habilitada con tiempo");
check(situacion(habilitadaHasta("bloqueada"), en(HORA)) === "habilitada", "situación: habilitada aunque siga en espera");
check(situacion(habilitadaHasta(), new Date(tN - HORA)) === "por_vencer", "situación: habilitada a 1 h de la nueva fecha → por vencer");
check(situacion(habilitadaHasta(), new Date(tN + MINUTO)) === "bloqueada_plazo", "situación: pasada la nueva fecha → bloqueada otra vez");
check(situacion(abierta("bloqueada"), en(-2 * DIA)) === "en_espera", "situación: en espera con tiempo");
check(situacion(abierta("bloqueada"), en(-HORA)) === "por_vencer", "situación: en espera que vence en 1 h → por vencer (sigue avisando)");
check(situacion(abierta(), en(-HORA)) === "por_vencer", "situación: por vencer");
check(situacion(abierta(), en(-2 * DIA)) === "pendiente", "situación: pendiente con tiempo");
check(situacion(completada(HORA), en(2 * HORA)) === "completada_tarde", "situación: completada tarde");
check(situacion(completada(-HORA), en(0)) === "completada", "situación: completada a tiempo");

// --- orden de "Mis tareas" ---
const conId = (id: number, t: TiemposTarea, actualizadoEn = VENCE) => ({ ...t, id, actualizadoEn });
const ordenadas = ordenarMisTareas([
  conId(1, completada(-HORA)),
  conId(2, { estado: "pendiente", venceEn: "2026-11-27T12:00:00Z", completadaEn: null }),
  conId(3, { estado: "bloqueada", venceEn: "2026-11-20T12:00:00Z", completadaEn: null }),
  conId(4, { estado: "anulada", venceEn: VENCE, completadaEn: null }, "2026-11-26T10:00:00Z"),
  conId(5, { estado: "pendiente", venceEn: "2026-11-24T12:00:00Z", completadaEn: null }),
]).map((t) => t.id);
check(JSON.stringify(ordenadas) === "[3,5,2,4,1]", "orden: abiertas por fecha límite (vencidas primero), después cerradas, la más nueva arriba: " + ordenadas);

// --- registro por persona ---
const ANA = "a";
const BETO = "b";
const tarea = (id: number, asignadoId: string, t: TiemposTarea) => ({ ...t, id, titulo: `Tarea ${id}`, asignadoId });
const registro = registroPorPersona(
  [
    tarea(1, ANA, completada(-HORA)), // a tiempo
    tarea(2, ANA, completada(2 * HORA)), // tarde 2 h
    tarea(3, ANA, completada(45 * MINUTO)), // tarde 45 min
    tarea(4, ANA, abierta()), // vencida (se mira 3 h después del plazo)
    tarea(5, ANA, abierta("bloqueada")), // en espera y vencida
    tarea(6, ANA, { estado: "anulada", venceEn: VENCE, completadaEn: null }),
    tarea(7, BETO, { estado: "pendiente", venceEn: "2026-12-01T12:00:00Z", completadaEn: null }),
  ],
  en(3 * HORA),
  new Map([[2, 1], [4, 2], [6, 1]]), // la 2 se habilitó 1 vez, la 4 dos y la anulada 1
);
const ra = registro.get(ANA)!;
check(ra.asignadas === 5, "registro: asignadas sin contar la anulada");
check(ra.anuladas === 1, "registro: la anulada va aparte");
check(ra.aTiempo === 1, "registro: completadas a tiempo");
check(ra.tarde.length === 2 && ra.tarde[0].milis === 2 * HORA && ra.tarde[1].milis === 45 * MINUTO, "registro: completadas tarde con su retraso, la peor primero");
check(ra.vencidas.length === 2 && ra.vencidas.every((v) => v.milis === 3 * HORA), "registro: vencidas abiertas con cuánto llevan (también la en espera)");
check(ra.enEspera === 1, "registro: en espera ahora");
check(ra.habilitaciones === 4, "registro: habilitaciones suma las de todas sus tareas (también la anulada)");
check(registroPorPersona([tarea(1, ANA, abierta())], en(HORA)).get(ANA)!.habilitaciones === 0, "registro: sin datos de habilitaciones, cero");
const rb = registro.get(BETO)!;
check(rb.asignadas === 1 && rb.vencidas.length === 0 && rb.tarde.length === 0, "registro: beto tiene una pendiente a tiempo");

// --- panel personal (arriba de "Mis tareas") ---
const ahoraPanel = en(3 * HORA);
const desde = (milis: number) => new Date(ahoraPanel.getTime() + milis).toISOString();
const pendienteQueVence = (milis: number): TiemposTarea => ({ estado: "pendiente", venceEn: desde(milis), completadaEn: null });
const panel = resumenPersonal(
  [
    completada(-HORA), // hecha a tiempo
    completada(2 * HORA), // hecha tarde
    abierta(), // pendiente vencida
    abierta("bloqueada"), // en espera y vencida
    habilitadaHasta(), // vencida pero habilitada (la nueva fecha es el 27/11)
    pendienteQueVence(10 * HORA), // por vencer
    pendienteQueVence(3 * DIA), // pendiente con tiempo
    { estado: "anulada", venceEn: VENCE, completadaEn: null },
  ],
  ahoraPanel,
);
check(panel.hechas.total === 2 && panel.hechas.aTiempo === 1 && panel.hechas.tarde === 1, "panel: hechas a tiempo y tarde");
check(panel.enEspera === 1, "panel: en espera ahora (también la vencida)");
check(panel.bloqueadasPorPlazo === 2, "panel: de las vencidas, las que nadie habilitó");
check(panel.pendientes === 2, "panel: pendientes que todavía están a tiempo (sin las vencidas ni las bloqueadas)");
check(panel.porVencer === 1, "panel: de las pendientes, las que vencen en 24 h o menos");
check(panel.vencidas === 3, "panel: vencidas sin hacer (pendiente, en espera y habilitada)");
check(resumenPersonal([pendienteQueVence(DIA)], ahoraPanel).porVencer === 1, "panel: justo 24 h todavía es por vencer");
check(resumenPersonal([pendienteQueVence(DIA + MINUTO)], ahoraPanel).porVencer === 0, "panel: 24 h y un minuto ya no");
const vacio = resumenPersonal([], ahoraPanel);
check(vacio.hechas.total === 0 && vacio.enEspera === 0 && vacio.pendientes === 0 && vacio.vencidas === 0 && vacio.bloqueadasPorPlazo === 0, "panel: sin tareas, todo en cero");

// --- textos de las vencidas (27/11) ---
check(NOMBRE_ESTADO.bloqueada === "En espera", "en pantalla, el estado 'bloqueada' de la base se llama En espera");
check(TEXTOS.explicacionPlazo.includes(QUIEN_HABILITA) && TEXTOS.avisoVencidaMia("X").includes(QUIEN_HABILITA), "el nombre de quien habilita sale de una sola constante");
check(TEXTOS.panelDetalleVencidas(2, 1).includes(QUIEN_HABILITA) && !TEXTOS.panelDetalleVencidas(2, 0).includes(QUIEN_HABILITA), "panel: 'hablá con…' solo si hay alguna bloqueada por plazo");

// --- validaciones (mismos límites que la base) ---
const UUID1 = "00000000-0000-0000-0000-000000000031";
const UUID2 = "00000000-0000-0000-0000-000000000032";
const base = { titulo: "Revisar trámite 1234", descripcion: "", asignados: [UUID1], vence: "2026-11-25T17:30" };
const antes = new Date("2026-11-25T12:00:00Z"); // 09:00 en Argentina
check(validarNuevaTarea(base, antes).ok, "una tarea válida pasa");
check(!validarNuevaTarea({ ...base, titulo: "ab" }, antes).ok, "título de 2 caracteres no");
check(validarNuevaTarea({ ...base, titulo: "x".repeat(120) }, antes).ok, "título de 120 sí");
check(!validarNuevaTarea({ ...base, titulo: "x".repeat(121) }, antes).ok, "título de 121 no");
check(!validarNuevaTarea({ ...base, titulo: "dos\nlíneas" }, antes).ok, "título de dos líneas no");
check(!validarNuevaTarea({ ...base, descripcion: "x".repeat(1001) }, antes).ok, "descripción de 1001 no");
check(!validarNuevaTarea({ ...base, asignados: [] }, antes).ok, "sin personas no");
check(!validarNuevaTarea({ ...base, asignados: [UUID1, UUID1] }, antes).ok, "persona repetida no");
check(validarNuevaTarea({ ...base, asignados: [UUID1, UUID2] }, antes).ok, "dos personas sí");
check(!validarNuevaTarea({ ...base, asignados: ["truco"] }, antes).ok, "un id que no es uuid no");
check(!validarNuevaTarea({ ...base, vence: "2026-11-25T08:59" }, antes).ok, "plazo en el pasado no");
const v = validarNuevaTarea({ ...base, titulo: "  con espacios  ", descripcion: "   " }, antes);
check(v.ok && v.datos.titulo === "con espacios" && v.datos.descripcion === null, "limpia el título y una descripción vacía queda en null");
check(validarPlazo("", antes) !== null, "plazo vacío no");

// --- vencimientos del día en el inicio (F1 de Baltazar) ---
// "Ahora": 27/11 10:00 de Argentina (13:00 UTC).
const ahoraV = new Date("2026-11-27T13:00:00Z");
const conVence = (iso: string, estado: "pendiente" | "bloqueada" | "completada" | "anulada" = "pendiente", extra: Partial<TiemposTarea> = {}): TiemposTarea => ({
  estado,
  venceEn: iso,
  completadaEn: estado === "completada" ? "2026-11-27T12:00:00Z" : null,
  ...extra,
});
const v1 = (t: TiemposTarea) => clasificarVencimientos([t], ahoraV);
check(v1(conVence("2026-11-28T02:59:00Z")).hoy === 1, "vencimientos: 23:59 de Argentina de hoy cuenta como hoy");
check(v1(conVence("2026-11-28T03:00:00Z")).hoy === 0, "vencimientos: las 00:00 del día siguiente no es hoy");
const haceUnMin = v1(conVence("2026-11-27T12:59:00Z"));
check(haceUnMin.vencidas === 1 && haceUnMin.hoy === 0, "vencimientos: vencida hace 1 minuto es vencida y no hoy");
check(v1(conVence("2026-11-27T13:00:00Z")).hoy === 1, "vencimientos: a la hora exacta todavía es 'hoy' (no vencida)");
check(v1(conVence("2026-11-27T18:00:00Z", "completada")).hoy === 0 && v1(conVence("2026-11-27T18:00:00Z", "anulada")).hoy === 0, "vencimientos: completada o anulada no cuenta");
check(v1(conVence("2026-11-27T18:00:00Z", "bloqueada")).hoy === 1, "vencimientos: una en espera que vence hoy cuenta");
// 02:00 UTC del 28 = 23:00 del 27 en Argentina: es hoy, no mañana.
check(v1(conVence("2026-11-28T02:00:00Z")).hoy === 1, "vencimientos: 02:00 UTC cae en el día anterior en Argentina");
// 02:00 UTC del 27 = 23:00 del 26: ya pasó (vencida).
check(v1(conVence("2026-11-27T02:00:00Z")).vencidas === 1, "vencimientos: 02:00 UTC del mismo día UTC es ayer en Argentina (vencida)");
check(v1(conVence("2026-11-26T12:00:00Z", "pendiente", { habilitadaHasta: "2026-11-27T21:00:00Z" })).hoy === 1, "vencimientos: habilitada con nueva fecha hoy cuenta en 'hoy', no como vencida");
check(v1(conVence("2026-11-26T12:00:00Z", "pendiente", { habilitadaHasta: "2026-11-28T21:00:00Z" })).hoy === 0, "vencimientos: habilitada hasta mañana no cuenta");
const varias = clasificarVencimientos([conVence("2026-11-27T20:00:00Z"), conVence("2026-11-27T21:00:00Z"), conVence("2026-11-25T12:00:00Z"), conVence("2026-12-01T12:00:00Z")], ahoraV);
check(varias.hoy === 2 && varias.vencidas === 1, "vencimientos: 2 de hoy y 1 vencida (la de diciembre no cuenta)");
check(TEXTOS.resumenVencimientos(1, 0) === "Tenés 1 tarea que vence hoy" && TEXTOS.resumenVencimientos(2, 3) === "Tenés 2 tareas que vencen hoy · 3 vencidas", "texto de vencimientos: singular y plural");
check(TEXTOS.resumenVencimientos(0, 1) === "Tenés 1 tarea vencida" && TEXTOS.resumenVencimientos(1, 1) === "Tenés 1 tarea que vence hoy · 1 vencida", "texto de vencimientos: solo vencidas y las dos en singular");

// --- empresa de la tarea (27/11) ---
check(validarEmpresa("") === null && validarEmpresa(null) === null && validarEmpresa(undefined) === null, "empresa vacía = Sin asignar");
check(validarEmpresa("bienestar") === "bienestar" && validarEmpresa("eminente") === "eminente" && validarEmpresa("pensando") === "pensando", "las tres empresas valen");
check(validarEmpresa("otra") === "invalida" && validarEmpresa("Pensando Salud") === "invalida" && validarEmpresa(3) === "invalida", "cualquier otra cosa no");
const conEmpresa = validarNuevaTarea({ ...base, empresa: "eminente" }, antes);
check(conEmpresa.ok && conEmpresa.datos.empresa === "eminente", "una tarea nueva con empresa");
const sinEmpresa = validarNuevaTarea(base, antes);
check(sinEmpresa.ok && sinEmpresa.datos.empresa === null, "sin elegir empresa queda Sin asignar");
check(!validarNuevaTarea({ ...base, empresa: "trucha" }, antes).ok, "con una empresa que no existe no pasa");
check(nombreEmpresa("bienestar") === "Bienestar Salud" && nombreEmpresa("eminente") === "Eminente Medicinal" && nombreEmpresa(null) === "Sin asignar", "nombres de las empresas");
check(FILTROS_EMPRESA.join() === "pensando,bienestar,eminente,sin", "el filtro tiene las tres empresas y 'Sin asignar'");
check(validarMotivo("   ") !== null, "motivo de espacios no");
check(validarMotivo("x".repeat(500)) === null, "motivo de 500 sí");
check(validarMotivo("x".repeat(501)) !== null, "motivo de 501 no");

// --- chat de la tarea: mensaje nuevo para cada lado ---
const T1 = "2026-11-25T15:00:00.000Z";
const T2 = "2026-11-25T16:00:00.000Z";
const sinChat = { ultimoMensajeDe: null, ultimoMensajeEn: null, vistoPorAsignadoEn: null, vistoPorAdminEn: null };
const deAdmin = { ultimoMensajeDe: "admin" as const, ultimoMensajeEn: T1, vistoPorAsignadoEn: null, vistoPorAdminEn: null };
const deAsignado = { ultimoMensajeDe: "asignado" as const, ultimoMensajeEn: T1, vistoPorAsignadoEn: null, vistoPorAdminEn: null };
check(!tieneMensajeNuevo(sinChat, "empleado") && !tieneMensajeNuevo(sinChat, "admin"), "chat: sin mensajes no hay nada nuevo");
check(tieneMensajeNuevo(deAdmin, "empleado"), "chat: el asignado ve nuevo un mensaje del admin que nunca abrió");
check(!tieneMensajeNuevo(deAdmin, "admin"), "chat: el admin no ve nuevo su propio mensaje");
check(tieneMensajeNuevo(deAsignado, "admin"), "chat: el admin ve nuevo un mensaje del asignado que nunca abrió");
check(!tieneMensajeNuevo(deAsignado, "empleado"), "chat: el asignado no ve nuevo su propio mensaje");
check(!tieneMensajeNuevo({ ...deAdmin, vistoPorAsignadoEn: T2 }, "empleado"), "chat: abierto después del mensaje ya no es nuevo");
check(tieneMensajeNuevo({ ...deAdmin, vistoPorAsignadoEn: "2026-11-25T14:00:00.000Z" }, "empleado"), "chat: abierto antes del mensaje sigue nuevo");
check(tieneMensajeNuevo({ ...deAdmin, vistoPorAsignadoEn: T1 }, "empleado") === false, "chat: abierto en el mismo instante no es nuevo (como en Consultas)");
check(tieneMensajeNuevo({ ...deAsignado, vistoPorAdminEn: T2 }, "admin") === false, "chat: el admin ya lo abrió");
check(tieneMensajeNuevo({ ...deAdmin, vistoPorAdminEn: T2 }, "empleado"), "chat: lo que vio el admin no apaga el punto del asignado");
check(tieneMensajeNuevo({ ...deAsignado, vistoPorAsignadoEn: T2 }, "admin"), "chat: lo que vio el asignado no apaga el punto del admin");

// --- de qué lado mira cada persona ---
const ASIG = "00000000-0000-0000-0000-0000000000a1";
const OTRO_ADMIN = "00000000-0000-0000-0000-0000000000a2";
check(ladoDeTarea({ asignadoId: ASIG }, { id: ASIG, esAdmin: false }) === "empleado", "lado: el asignado mira como empleado");
check(ladoDeTarea({ asignadoId: ASIG }, { id: ASIG, esAdmin: true }) === "empleado", "lado: un admin en su propia tarea mira como empleado");
check(ladoDeTarea({ asignadoId: ASIG }, { id: OTRO_ADMIN, esAdmin: true }) === "admin", "lado: un admin en la tarea de otro mira como admin");
check(ladoDeTarea({ asignadoId: ASIG }, { id: OTRO_ADMIN, esAdmin: false }) === null, "lado: quien no es asignado ni admin no tiene lado");

// --- cuántas tareas con mensajes nuevos (menú, campana y tarjeta del día) ---
const tareaDe = (asignadoId: string, chat: Partial<typeof deAdmin | typeof deAsignado>) => ({ asignadoId, ...sinChat, ...chat });
const todas = [
  tareaDe(ASIG, deAdmin), // del asignado, mensaje nuevo del admin
  tareaDe(ASIG, { ...deAdmin, vistoPorAsignadoEn: T2 }), // ya leída
  tareaDe(ASIG, deAsignado), // la última la escribió él
  tareaDe(OTRO_ADMIN, deAdmin), // de otro admin, con mensaje de admin
  tareaDe(OTRO_ADMIN, deAsignado), // de otro admin, que le escribió el asignado
  tareaDe(ASIG, sinChat),
];
const comoEmpleado = contarMensajesNuevos(todas.filter((t) => t.asignadoId === ASIG), ASIG, false);
check(comoEmpleado.mias === 1 && comoEmpleado.admin === 0, "conteo: un empleado cuenta solo sus mensajes nuevos y nunca los del lado admin");
const comoAdmin = contarMensajesNuevos(todas, OTRO_ADMIN, true);
check(comoAdmin.mias === 1 && comoAdmin.admin === 1, "conteo: un admin separa lo de sus tareas (lado empleado) de lo de las ajenas (lado admin)");
const adminSinSusTareas = contarMensajesNuevos(todas, "00000000-0000-0000-0000-0000000000a3", true);
check(adminSinSusTareas.mias === 0 && adminSinSusTareas.admin === 2, "conteo: un admin cuenta como suyas (lado admin) las tareas ajenas con mensaje del asignado sin abrir");
check(contarMensajesNuevos([], ASIG, true).mias === 0, "conteo: sin tareas, cero");

// --- los mensajes ya listos para el chat ---
const MSJ = [
  { id: 1, autorId: ASIG, autorNombre: "Ana", deAdmin: false, texto: "Hola", creadoEn: T1 },
  { id: 2, autorId: OTRO_ADMIN, autorNombre: "Beto", deAdmin: true, texto: "Chau", creadoEn: T2 },
  { id: 3, autorId: null, autorNombre: null, deAdmin: true, texto: "Anónimo", creadoEn: T2 },
];
const vistaEmp = mensajesTareaParaChat(MSJ, "empleado", ASIG);
check(vistaEmp[0].propio && vistaEmp[0].autor === null, "mensajes: el asignado ve lo suyo a la derecha y sin nombre");
check(!vistaEmp[1].propio && vistaEmp[1].autor === "Beto", "mensajes: el asignado ve el del admin a la izquierda con su nombre");
check(vistaEmp[2].autor === "Administración", "mensajes: sin nombre ni autor, el admin se muestra como Administración");
const vistaAdm = mensajesTareaParaChat(MSJ, "admin", "00000000-0000-0000-0000-0000000000a3");
check(!vistaAdm[0].propio && vistaAdm[0].autor === "Ana", "mensajes: el admin ve el del asignado a la izquierda con nombre");
check(vistaAdm[1].propio && vistaAdm[1].autor === "Beto", "mensajes: un admin ve a la derecha lo de otro admin, con su nombre");
check(mensajesTareaParaChat(MSJ, "admin", OTRO_ADMIN)[1].autor === null, "mensajes: un admin no ve su propio nombre");
check(vistaEmp[0].autorClave === ASIG && vistaEmp[2].autorClave === "admin", "mensajes: la clave de autor agrupa (por persona o, sin persona, por lado)");

// --- un texto para cada código de error de la base ---
const CODIGOS_BASE = [
  "no_autorizado", "titulo_invalido", "descripcion_larga", "asignados_invalidos", "plazo_pasado", "plazo_igual",
  "tarea_no_encontrada", "estado_invalido", "solo_admin", "solo_asignado", "transicion_invalida",
  "motivo_obligatorio", "motivo_largo",
  // chat de la tarea (enviar_mensaje_tarea)
  "tarea_anulada", "demasiados_mensajes", "texto_vacio", "texto_largo",
  // vencidas (habilitar_tarea_vencida, cambiar_estado_tarea, cambiar_plazo_tarea)
  "tarea_vencida", "tarea_vencida_usar_habilitar", "tarea_no_vencida", "solo_habilitador", "no_habilitas_la_tuya",
  // empresa (crear_tareas, cambiar_empresa_tarea)
  "empresa_invalida", "empresa_igual",
];
check(CODIGOS_BASE.every((c) => typeof ERRORES_TAREAS[c] === "string"), "hay un texto para cada código de error de la base");
check(codigoDeError("ERROR: motivo_obligatorio", Object.keys(ERRORES_TAREAS)) === "motivo_obligatorio", "reconoce el código dentro del mensaje");

// --- avisos en vivo de tarea nueva y preferencia de sonido ---
check(leerAvisoTimbre({ tipo: "tarea_nueva", id: 7 })?.tipo === "tarea_nueva", "aviso: acepta tarea_nueva con id válido");
check(leerAvisoTimbre({ tipo: "tarea", id: 7 })?.tipo === "tarea", "aviso: sigue aceptando mensajes de tarea");
check(leerAvisoTimbre({ tipo: "consulta", id: 7 })?.tipo === "consulta", "aviso: sigue aceptando mensajes de consulta");
check(leerAvisoTimbre({ tipo: "otro", id: 7 }) === null, "aviso: rechaza tipos desconocidos");
check(leerAvisoTimbre({ tipo: "tarea_nueva", id: 0 }) === null && leerAvisoTimbre({ tipo: "tarea_nueva", id: 1.5 }) === null, "aviso: rechaza id cero o decimal");
check(leerAvisoTimbre(null) === null && leerAvisoTimbre("tarea_nueva") === null, "aviso: rechaza payloads que no son objetos");

check(esTareaNueva({ tipo: "tarea_nueva", id: 5 }) === true, "esTareaNueva: detecta tarea_nueva");
check(esTareaNueva({ tipo: "tarea", id: 5 }) === false && esTareaNueva({ tipo: "consulta", id: 5 }) === false, "esTareaNueva: no confunde mensajes de chat");

check(sonidoEstaSilenciado(null) === false, "sonido: por defecto viene activado");
check(sonidoEstaSilenciado("si") === false, "sonido: 'si' mantiene el sonido activado");
check(sonidoEstaSilenciado("no") === true, "sonido: 'no' lo deja silenciado");
check(valorParaGuardarSonido(true) === "no" && valorParaGuardarSonido(false) === "si", "sonido: serializa silencio como 'no' y activo como 'si'");

check(debeSonarAviso({ tipo: "tarea_nueva", id: 5 }, false) === true, "debeSonarAviso: suena con tarea_nueva y sin silencio");
check(debeSonarAviso({ tipo: "tarea_nueva", id: 5 }, true) === false, "debeSonarAviso: no suena si está silenciado");
check(debeSonarAviso({ tipo: "tarea", id: 5 }, false) === false, "debeSonarAviso: no suena para mensajes de chat de tarea");
check(debeSonarAviso({ tipo: "consulta", id: 5 }, false) === false, "debeSonarAviso: no suena para mensajes de consulta");
check(debeSonarAviso({ tipo: "tarea_nueva", id: 0 }, false) === false, "debeSonarAviso: no suena con id inválido");

check(rutaDeTareaNueva(42) === "/tareas/42", "rutaDeTareaNueva: arma la URL de la tarea");
check(esHoraExtraNueva({ tipo: "hora_extra_nueva", id: 7 }) && rutaDeHoraExtraAdmin(7) === "/admin/horas-extra/7", "timbre hora_extra_nueva");
check(esHoraExtraResuelta({ tipo: "hora_extra_resuelta", id: 7 }) && rutaDeHoraExtraMias(7) === "/mi-jornada/horas-extra/7", "timbre hora_extra_resuelta");
check(
  debeSonarAvisoHoraExtra({ tipo: "hora_extra_nueva", id: 7 }, true, false) === true &&
    debeSonarAvisoHoraExtra({ tipo: "hora_extra_nueva", id: 7 }, false, false) === false &&
    debeSonarAvisoHoraExtra({ tipo: "hora_extra_resuelta", id: 7 }, false, false) === true &&
    debeSonarAvisoHoraExtra({ tipo: "hora_extra_resuelta", id: 7 }, false, true) === false,
  "debeSonarAvisoHoraExtra respeta rol y silencio",
);

// --- asignar tareas con permiso (17/12): el lado "asignador" del chat ---
// Quien asignó (y no es admin) escribe del lado "admin", pero tiene su propia marca de "visto".
const deAna = { ultimoMensajeDe: "asignado" as const, ultimoMensajeEn: T1, vistoPorAsignadoEn: T2, vistoPorAdminEn: null, vistoPorAsignadorEn: null };
check(tieneMensajeNuevo(deAna, "asignador"), "asignador: un mensaje de la persona asignada sin abrir es nuevo");
check(tieneMensajeNuevo({ ...deAna, vistoPorAdminEn: T2 }, "asignador"), "asignador: que un admin lo haya abierto no lo apaga");
check(!tieneMensajeNuevo({ ...deAna, vistoPorAsignadorEn: T2 }, "asignador"), "asignador: abierto por quien asignó ya no es nuevo");
check(!tieneMensajeNuevo({ ...deAna, vistoPorAsignadorEn: T1 }, "asignador"), "asignador: abierto en el mismo instante no es nuevo");
check(tieneMensajeNuevo({ ...deAna, vistoPorAsignadorEn: "2026-11-25T14:00:00.000Z" }, "asignador"), "asignador: abierto antes del mensaje sigue nuevo");
check(!tieneMensajeNuevo({ ...deAna, ultimoMensajeDe: "admin" }, "asignador"), "asignador: lo último lo escribió su lado, no es nuevo");
check(!tieneMensajeNuevo(sinChat, "asignador"), "asignador: sin mensajes no hay nada nuevo");
check(tieneMensajeNuevo(deAdmin, "asignador") === false, "asignador: no usa la marca del admin ni del asignado");
check(tieneMensajeNuevo({ ...deAna, vistoPorAsignadorEn: undefined }, "asignador"), "asignador: sin la marca (dato viejo) cuenta como sin abrir");

check(vistoDelOtroLado({ ...sinChat, vistoPorAsignadorEn: null }) === null, "visto del otro lado: ninguno");
check(vistoDelOtroLado({ ...sinChat, vistoPorAdminEn: T1 }) === T1, "visto del otro lado: solo un admin");
check(vistoDelOtroLado({ ...sinChat, vistoPorAsignadorEn: T2 }) === T2, "visto del otro lado: solo quien asignó");
check(vistoDelOtroLado({ ...sinChat, vistoPorAdminEn: T1, vistoPorAsignadorEn: T2 }) === T2, "visto del otro lado: los dos, el más nuevo (asignador)");
check(vistoDelOtroLado({ ...sinChat, vistoPorAdminEn: T2, vistoPorAsignadorEn: T1 }) === T2, "visto del otro lado: los dos, el más nuevo (admin)");
check(vistoDelOtroLado(sinChat) === null, "visto del otro lado: sin la marca de asignador en el dato");

const PERSONA_X = "aaaaaaaa-0000-4000-8000-000000000001";
const ASIGNADOR_X = "bbbbbbbb-0000-4000-8000-000000000002";
const TERCERO_X = "cccccccc-0000-4000-8000-000000000003";
check(ladoDeTarea({ asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, { id: ASIGNADOR_X, esAdmin: false, asignaTareas: true }) === "asignador", "lado: quien creó la tarea y tiene el permiso mira como asignador");
check(ladoDeTarea({ asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, { id: ASIGNADOR_X, esAdmin: false }) === null, "lado: sin el permiso no le corresponde");
check(ladoDeTarea({ asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, { id: TERCERO_X, esAdmin: false, asignaTareas: true }) === null, "lado: otra persona con el permiso no es el asignador");
check(ladoDeTarea({ asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, { id: ASIGNADOR_X, esAdmin: true, asignaTareas: true }) === "admin", "lado: un admin sigue mirando como admin");
check(ladoDeTarea({ asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, { id: PERSONA_X, esAdmin: false, asignaTareas: true }) === "empleado", "lado: la persona asignada mira como asignada");

const tareasMezcla = [
  { ...deAna, asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X }, // nuevo para quien asignó
  { ...deAna, asignadoId: PERSONA_X, creadoPorId: ASIGNADOR_X, vistoPorAsignadorEn: T2 }, // ya abierto
  { ...deAdmin, asignadoId: ASIGNADOR_X, creadoPorId: TERCERO_X }, // mía, con mensaje del admin
  { ...deAna, asignadoId: PERSONA_X, creadoPorId: TERCERO_X }, // de otro asignador: no cuenta
];
const conteoAsig = contarMensajesNuevos(tareasMezcla, ASIGNADOR_X, false, true);
check(conteoAsig.mias === 1 && conteoAsig.admin === 0 && conteoAsig.asignadas === 1, "conteo: quien asigna cuenta las suyas como asignada y las que creó aparte");
const conteoSinPermiso = contarMensajesNuevos(tareasMezcla, ASIGNADOR_X, false);
check(conteoSinPermiso.mias === 1 && conteoSinPermiso.asignadas === 0, "conteo: sin el permiso, las que creó no cuentan");
const conteoAdmin = contarMensajesNuevos(tareasMezcla, ASIGNADOR_X, true, true);
check(conteoAdmin.asignadas === 0, "conteo: para un admin no cambia nada (asignadas 0)");

// --- textos de los errores nuevos ---
check(typeof ERRORES_TAREAS.asignado_no_permitido === "string" && ERRORES_TAREAS.asignado_no_permitido.length > 10, "hay un texto para asignado_no_permitido");
check(ERRORES_TAREAS.asignado_no_permitido.includes("habilitó"), "asignado_no_permitido explica que lo habilita un administrador");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
