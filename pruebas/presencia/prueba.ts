// Pruebas de las funciones puras de Presencia (sin base ni red). Datos inventados.
// TDD: esta suite se escribe antes de implementar; ver docs/PLAN_PRESENCIA.md Task 3.
import { register } from "node:module";

// Deja importar módulos TS sin extensión con `node` a secas.
register(new URL("./resolver.mjs", import.meta.url));

const fechas = await import("../../src/lib/presencia/fechas");
const { hoyEnZona, minutosDesdeMedianoche, ZONA } = fechas;
const { cortarPorDia, fusionarSolapados } = await import("../../src/lib/presencia/cortes");
const { minutosSolapados, esperadoMinutos, realesMinutos } = await import("../../src/lib/presencia/almuerzo");
const { resolverHorarioFecha } = await import("../../src/lib/presencia/horario-fecha");
const { cumplimientoPct, estadoDelDia, esTarde, salidaAnticipada } = await import("../../src/lib/presencia/cumplimiento");
const { estadoVivo } = await import("../../src/lib/presencia/estados");
const { NOMBRE_ESTADO_DIA, NOMBRE_ESTADO_VIVO, TEXTOS } = await import("../../src/lib/presencia/textos");
const { decidirLider, esUltimaPestana, removerPestana, esLider, CLAVE_PESTANAS } = await import(
  "../../src/lib/presencia/pestanas"
);

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const igual = (a: unknown, b: unknown, m: string) => check(JSON.stringify(a) === JSON.stringify(b), `${m} (${JSON.stringify(a)} ≠ ${JSON.stringify(b)})`);

// ---------- fechas ----------
check(ZONA === "America/Argentina/Buenos_Aires", "ZONA = America/Argentina/Buenos_Aires");
check(hoyEnZona(new Date("2026-12-04T23:30-03:00")) === "2026-12-04", "hoyEnZona 23:30 AR");
check(hoyEnZona(new Date("2026-12-05T02:30:00Z")) === "2026-12-04", "hoyEnZona 02:30 UTC = 23:30 AR del día anterior");
check(hoyEnZona(new Date("2026-12-05T01:00:00Z")) === "2026-12-04", "a las 22 h de AR ya no es mañana en UTC");
check(hoyEnZona(new Date("2026-12-04T03:00:00Z")) === "2026-12-04", "media noche AR");
check(hoyEnZona(new Date("2026-12-04T02:59:00Z")) === "2026-12-03", "23:59 AR del día anterior");
check(hoyEnZona(new Date("2026-12-04T12:00:00Z"), "UTC") === "2026-12-04", "hoyEnZona con zona propia");
check(hoyEnZona(new Date("2026-12-04T12:00:00Z"), "America/Argentina/Buenos_Aires") === "2026-12-04", "hoyEnZona con zona explícita");
check(minutosDesdeMedianoche(new Date("2026-12-04T14:30-03:00")) === 870, "minutosDesdeMedianoche 14:30 → 870");
check(minutosDesdeMedianoche(new Date("2026-12-04T03:00:00Z")) === 0, "minutosDesdeMedianoche medianoche AR");
check(minutosDesdeMedianoche(new Date("2026-12-04T02:59:00Z")) === 23 * 60 + 59, "minutosDesdeMedianoche 23:59 AR");
check(minutosDesdeMedianoche(new Date("2026-12-04T17:30:00Z")) === 14 * 60 + 30, "minutosDesdeMedianoche desde UTC");
check(minutosDesdeMedianoche(new Date("2026-12-04T12:00:00Z"), "UTC") === 12 * 60, "minutosDesdeMedianoche zona propia");
check(minutosDesdeMedianoche(new Date("2026-12-04T23:59:30-03:00")) === 23 * 60 + 59 + 0.5, "minutosDesdeMedianoche con segundos");

// ---------- cortes: medianoche ----------
// Sesión 2026-12-04T23:30-03:00 → 2026-12-05T00:30-03:00 se parte en 30 + 30 min (Review Focus 2).
const nocturna = cortarPorDia(
  [{ started_at: "2026-12-04T23:30-03:00", ended_at: "2026-12-05T00:30-03:00", last_heartbeat_at: "2026-12-05T00:30-03:00" }],
  new Date("2026-12-05T03:31:00Z"),
);
check(nocturna.length === 2, "medianoche: dos pedazos");
const p4 = nocturna.find((p: { fecha: string }) => p.fecha === "2026-12-04");
const p5 = nocturna.find((p: { fecha: string }) => p.fecha === "2026-12-05");
check(Boolean(p4 && p5), "medianoche: un pedazo por día");
check(p4 && Math.abs(p4.minutos - 30) < 1e-9, "medianoche: 30 min del 4/12");
check(p5 && Math.abs(p5.minutos - 30) < 1e-9, "medianoche: 30 min del 5/12");
check(p4?.inicio === "2026-12-05T02:30:00.000Z" && p4?.fin === "2026-12-05T03:00:00.000Z", "medianoche: inicio/fin del 4/12");
check(p5?.inicio === "2026-12-05T03:00:00.000Z" && p5?.fin === "2026-12-05T03:30:00.000Z", "medianoche: inicio/fin del 5/12");

// Varias medianoches.
const tresDias = cortarPorDia(
  [{ started_at: "2026-12-04T22:00-03:00", ended_at: "2026-12-06T01:00-03:00", last_heartbeat_at: "" }],
  new Date("2026-12-06T04:00:00Z"),
);
check(tresDias.length === 3, "tres días: tres pedazos");
check(
  Math.abs((tresDias.find((p: { fecha: string }) => p.fecha === "2026-12-04")?.minutos ?? -1) - 120) < 1e-9,
  "tres días: 120 min el primero",
);
check(
  Math.abs((tresDias.find((p: { fecha: string }) => p.fecha === "2026-12-05")?.minutos ?? -1) - 1440) < 1e-9,
  "tres días: 1440 min el día entero",
);
check(
  Math.abs((tresDias.find((p: { fecha: string }) => p.fecha === "2026-12-06")?.minutos ?? -1) - 60) < 1e-9,
  "tres días: 60 min el último",
);

// Sesiones abiertas se cortan hasta `ahora`.
const abierta = cortarPorDia(
  [{ started_at: "2026-12-04T08:00-03:00", ended_at: null, last_heartbeat_at: "2026-12-04T09:00-03:00" }],
  new Date("2026-12-04T10:30-03:00"),
);
check(abierta.length === 1 && Math.abs(abierta[0].minutos - 150) < 1e-9, "sesión abierta se corta hasta ahora");
const abiertaMedianoche = cortarPorDia(
  [{ started_at: "2026-12-04T23:00-03:00", ended_at: null, last_heartbeat_at: "" }],
  new Date("2026-12-05T00:30-03:00"),
);
check(abiertaMedianoche.length === 2, "sesión abierta que cruza medianoche: se corta en dos hasta ahora");
check(Math.abs((abiertaMedianoche[1]?.minutos ?? -1) - 30) < 1e-9, "sesión abierta: 30 min del día siguiente");
// Una sesión abierta no cuenta lo que no pasó todavía.
const abiertaFuturo = cortarPorDia([{ started_at: "2026-12-04T08:00-03:00", ended_at: null, last_heartbeat_at: "" }], new Date("2026-12-04T09:00-03:00"));
check(Math.abs(abiertaFuturo[0].minutos - 60) < 1e-9, "sesión abierta: no cuenta más que hasta ahora");
// Cerradas: cuenta hasta ended_at, no hasta ahora.
const cerrada = cortarPorDia(
  [{ started_at: "2026-12-04T08:00-03:00", ended_at: "2026-12-04T09:00-03:00", last_heartbeat_at: "" }],
  new Date("2026-12-04T18:00-03:00"),
);
check(Math.abs(cerrada[0].minutos - 60) < 1e-9, "sesión cerrada: cuenta hasta ended_at");
// Sesiones inválidas / vacías.
check(cortarPorDia([], new Date()).length === 0, "sin sesiones");
check(
  cortarPorDia([{ started_at: "2026-12-04T08:00-03:00", ended_at: "2026-12-04T08:00-03:00", last_heartbeat_at: "" }], new Date("2026-12-04T10:00-03:00")).length === 0,
  "sesión sin duración no genera pedazos",
);
check(
  cortarPorDia([{ started_at: "2026-12-04T08:00-03:00", ended_at: "2026-12-04T07:00-03:00", last_heartbeat_at: "" }], new Date("2026-12-04T10:00-03:00")).length === 0,
  "sesión con fin antes del inicio no genera pedazos",
);
// Orden por inicio.
const desordenadas = cortarPorDia(
  [
    { started_at: "2026-12-04T09:00-03:00", ended_at: "2026-12-04T10:00-03:00", last_heartbeat_at: "" },
    { started_at: "2026-12-04T08:00-03:00", ended_at: "2026-12-04T08:30-03:00", last_heartbeat_at: "" },
  ],
  new Date("2026-12-04T11:00-03:00"),
);
check(desordenadas[0].inicio < desordenadas[1].inicio, "ordenadas por inicio");

// ---------- fusionarSolapados ----------
// Dos sesiones solapadas del mismo día no duplican minutos.
const fecha = "2026-12-04";
const s1 = { fecha, inicio: `${fecha}T08:00-03:00`, fin: `${fecha}T09:00-03:00`, minutos: 60 };
const s2 = { fecha, inicio: `${fecha}T08:30-03:00`, fin: `${fecha}T09:30-03:00`, minutos: 60 };
const fusionadas = fusionarSolapados([s1, s2]);
check(fusionadas.length === 1, "solapadas: una sola");
check(Math.abs((fusionadas[0]?.minutos ?? -1) - 90) < 1e-9, "solapadas: 90 min sin duplicar");
check(fusionadas[0]?.inicio === `${fecha}T11:00:00.000Z`, "solapadas: inicio = el más temprano");
check(fusionadas[0]?.fin === `${fecha}T12:30:00.000Z`, "solapadas: fin = el más tardío");
// Conteo de minutos vía realesMinutos no duplica.
check(Math.abs(realesMinutos([s1, s2], null) - 90) < 1e-9, "realesMinutos con solapadas no duplica");
// Dos sesiones del mismo día que NO se pisan no se fusionan.
const separadas = fusionarSolapados([s1, { ...s2, inicio: `${fecha}T10:00-03:00`, fin: `${fecha}T11:00-03:00` }]);
check(separadas.length === 2, "no solapadas: no se fusionan");
// Mismo horario, días distintos.
const otroDia = fusionarSolapados([s1, { ...s1, fecha: "2026-12-05", inicio: "2026-12-05T08:00-03:00", fin: "2026-12-05T09:00-03:00" }]);
check(otroDia.length === 2, "mismo horario otro día: no se fusionan");
// Contenida dentro de otra.
const contenida = fusionarSolapados([
  { fecha, inicio: `${fecha}T08:00-03:00`, fin: `${fecha}T10:00-03:00`, minutos: 120 },
  { fecha, inicio: `${fecha}T08:30-03:00`, fin: `${fecha}T09:00-03:00`, minutos: 30 },
]);
check(contenida.length === 1 && Math.abs(contenida[0].minutos - 120) < 1e-9, "contenida no agrega");
// Idénticas.
check(fusionarSolapados([s1, s1]).length === 1, "idénticas se fusionan en una");
check(fusionarSolapados([]).length === 0, "vacío");

// ---------- almuerzo ----------
// `minutosSolapados`.
check(minutosSolapados({ inicio: "2026-12-04T08:00-03:00", fin: "2026-12-04T12:10-03:00" }, { inicio: "2026-12-04T12:00-03:00", fin: "2026-12-04T12:30-03:00" }) === 10, "minutosSolapados 10");
check(minutosSolapados({ inicio: "2026-12-04T08:00-03:00", fin: "2026-12-04T13:00-03:00" }, { inicio: "2026-12-04T12:00-03:00", fin: "2026-12-04T12:30-03:00" }) === 30, "minutosSolapados 30");
check(minutosSolapados({ inicio: "2026-12-04T08:00-03:00", fin: "2026-12-04T12:00-03:00" }, { inicio: "2026-12-04T12:00-03:00", fin: "2026-12-04T12:30-03:00" }) === 0, "minutosSolapados: borde no cuenta");
check(minutosSolapados({ inicio: "2026-12-04T12:15-03:00", fin: "2026-12-04T12:45-03:00" }, { inicio: "2026-12-04T12:00-03:00", fin: "2026-12-04T12:30-03:00" }) === 15, "minutosSolapados: pisada parcial");
check(minutosSolapados({ inicio: "2026-12-04T08:00-03:00", fin: "2026-12-04T09:00-03:00" }, { inicio: "2026-12-04T12:00-03:00", fin: "2026-12-04T12:30-03:00" }) === 0, "minutosSolapados: nada");

// Almuerzo 12:00–12:30.
const almuerzo1230 = { desde: "12:00", hasta: "12:30", descontar: true };
const diaSimple = { horario_id: 1, dia: 1, entrada: "08:00", salida: "16:00" };
// `esperadoMinutos`.
check(esperadoMinutos(null, null) === 0, "esperadoMinutos sin día");
check(esperadoMinutos(diaSimple, null) === 480, "esperadoMinutos sin almuerzo");
check(esperadoMinutos(diaSimple, almuerzo1230) === 450, "esperadoMinutos resta la franja si se descuenta");
check(esperadoMinutos(diaSimple, { ...almuerzo1230, descontar: false }) === 480, "esperadoMinutos sin descontar_almuerzo no resta");
check(esperadoMinutos({ ...diaSimple, entrada: "08:00", salida: "12:00" }, almuerzo1230) === 240, "esperadoMinutos almuerzo fuera de la ventana no resta");
check(esperadoMinutos({ ...diaSimple, salida: "08:00" }, almuerzo1230) === 0, "esperadoMinutos salida no posterior a entrada");
check(esperadoMinutos(diaSimple, { desde: "12:00", hasta: "12:30", descontar: true }) === 450, "esperadoMinutos con HH:MM");
// `realesMinutos`. Sesiones de un mismo día; sesión 8:00–13:00.
const t8 = `${fecha}T08:00-03:00`;
check(realesMinutos([{ inicio: t8, fin: `${fecha}T13:00-03:00` }], almuerzo1230) === 270, "realesMinutos 8–13 descuenta 30");
check(realesMinutos([{ inicio: t8, fin: `${fecha}T12:10-03:00` }], almuerzo1230) === 240, "realesMinutos 8–12:10 descuenta 10");
check(realesMinutos([{ inicio: t8, fin: `${fecha}T13:00-03:00` }], { ...almuerzo1230, descontar: false }) === 300, "realesMinutos sin descontar_almuerzo descuenta 0");
check(realesMinutos([{ inicio: t8, fin: `${fecha}T13:00-03:00` }], null) === 300, "realesMinutos sin almuerzo descuenta 0");
check(realesMinutos([{ inicio: t8, fin: `${fecha}T13:00-03:00` }], { ...almuerzo1230, desde: "14:00", hasta: "14:30" }) === 300, "realesMinutos sin solapamiento no resta");
// Solapamiento real: sesión que entra y sale dentro de la franja saca solo lo que hubo.
check(realesMinutos([{ inicio: `${fecha}T12:10-03:00`, fin: `${fecha}T12:20-03:00` }], almuerzo1230) === 0, "realesMinutos sesión dentro del almuerzo");
check(realesMinutos([{ inicio: `${fecha}T12:10-03:00`, fin: `${fecha}T12:20-03:00` }], almuerzo1230) === 0, "realesMinutos: total real = 10, descuenta 10");
// Reconexiones durante la jornada suman todas las sesiones; el almuerzo se descuenta una vez, por solapamiento real.
check(
  realesMinutos(
    [
      { inicio: t8, fin: `${fecha}T12:10-03:00` },
      { inicio: `${fecha}T12:40-03:00`, fin: `${fecha}T17:00-03:00` },
    ],
    almuerzo1230,
  ) === 500,
  "realesMinutos reconexiones: suma todas, descuenta 30 min reales",
);
check(realesMinutos([], almuerzo1230) === 0, "realesMinutos vacío");

// ---------- horario-fecha ----------
// Asignación + días + excepciones + feriados + fecha.
const fechaBase = "2026-12-15"; // martes
function diaISO(fechaStr: string): number {
  const [y, m, d] = fechaStr.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}
const diasMartesJueves = [1, 2, 3, 4, 5].map((dia) => ({ horario_id: 1, dia, entrada: "08:00", salida: "16:00" }));

check(resolverHorarioFecha([], [], [], [], fechaBase) === null, "sin horario → null");
check(resolverHorarioFecha([{ horario_id: 1, valid_from: "2026-12-15", valid_to: null }], diasMartesJueves, [], [], "2026-12-15") !== null, "asignación vigente");
check(diaISO(fechaBase) === 2, "control: 15/12/2026 es martes");

// `valid_from` 15/12 → el 15 aplica.
const desde15 = [{ horario_id: 1, valid_from: "2026-12-15", valid_to: null }];
check(resolverHorarioFecha(desde15, diasMartesJueves, [], [], "2026-12-15") !== null, "valid_from 15/12: el 15 aplica");
check(resolverHorarioFecha(desde15, diasMartesJueves, [], [], "2026-12-14") === null, "valid_from 15/12: el 14 no");
check(resolverHorarioFecha(desde15, diasMartesJueves, [], [], "2026-12-16") !== null, "valid_from 15/12: el 16 sí");
// `valid_to` 15/12 (exclusivo) → el 15 ya no aplica; el 14 sí.
const hasta15 = [{ horario_id: 1, valid_from: "2026-12-01", valid_to: "2026-12-15" }];
check(resolverHorarioFecha(hasta15, diasMartesJueves, [], [], "2026-12-14") !== null, "valid_to 15/12: el 14 sí");
check(resolverHorarioFecha(hasta15, diasMartesJueves, [], [], "2026-12-15") === null, "valid_to 15/12: el 15 ya no");
// Días sin horario.
check(resolverHorarioFecha(desde15, diasMartesJueves, [], [], "2026-12-19") === null, "sábado sin horario_dias → null"); // 19/12/2026 sábado
check(resolverHorarioFecha(desde15, diasMartesJueves.filter((d) => d.dia !== 2), [], [], "2026-12-15") === null, "día sin horario_dias → null");
check(resolverHorarioFecha(desde15, [{ horario_id: 2, dia: 2, entrada: "08:00", salida: "16:00" }], [], [], "2026-12-15") === null, "horario_dias de otro horario no cuenta");
// Ventana del día correcta.
const ventana = resolverHorarioFecha(desde15, diasMartesJueves, [], [], "2026-12-15");
check(ventana?.tipo === "trabaja" && ventana.entrada === "08:00" && ventana.salida === "16:00", "ventana del día");
// Otra asignación vigente pisa la anterior cerrada (historial).
const historial = [
  { horario_id: 1, valid_from: "2026-12-01", valid_to: "2026-12-15" },
  { horario_id: 2, valid_from: "2026-12-15", valid_to: null },
];
const diasHistorial = [1, 2].flatMap((dia) => [
  { horario_id: 1, dia, entrada: "08:00", salida: "16:00" },
  { horario_id: 2, dia, entrada: "10:00", salida: "18:00" },
]);
check(resolverHorarioFecha(historial, diasHistorial, [], [], "2026-12-14")?.tipo === "trabaja", "historial: antes del 15 sí");
const antes15 = resolverHorarioFecha(historial, diasHistorial, [], [], "2026-12-14");
check(antes15?.tipo === "trabaja" && antes15.entrada === "08:00", "historial: antes del 15 con el viejo");
const despues15 = resolverHorarioFecha(historial, diasHistorial, [], [], "2026-12-15");
check(despues15?.tipo === "trabaja" && despues15.entrada === "10:00", "historial: después del 15 con el nuevo");

// Excepción `trabaja` pisa al horario fijo.
const conExcepcionTrabaja = resolverHorarioFecha(
  desde15,
  diasMartesJueves,
  [{ fecha: "2026-12-15", tipo: "trabaja", entrada: "08:00", salida: "12:00" }],
  [],
  "2026-12-15",
);
check(conExcepcionTrabaja?.tipo === "trabaja" && conExcepcionTrabaja.entrada === "08:00" && conExcepcionTrabaja.salida === "12:00", "excepción trabaja pisa al horario fijo");
// "Juan el 24/12 trabaja 8–12 no cambia su horario fijo": la excepción no toca otros días.
check(
  (() => {
    const r = resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-24", tipo: "trabaja", entrada: "08:00", salida: "12:00" }], [], "2026-12-25");
    return r?.tipo === "trabaja" && r.entrada === "08:00" && r.salida === "16:00";
  })(),
  "excepción trabaja ese día no cambia otros días",
);
// Excepción `trabaja` ese día aplica aunque no haya asignación vigente.
check(
  resolverHorarioFecha([], [], [{ fecha: "2026-12-15", tipo: "trabaja", entrada: "08:00", salida: "12:00" }], [], "2026-12-15")?.tipo === "trabaja",
  "excepción trabaja sin asignación",
);
// Excepción `libre` ese día → `libre`.
check(resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-15", tipo: "libre" }], [], "2026-12-15")?.tipo === "libre", "excepción libre ese día → libre");
check(resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-16", tipo: "libre" }], [], "2026-12-15")?.tipo !== "libre", "excepción libre otro día no");
// Excepción `feriado` ese día.
check(resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-15", tipo: "feriado" }], [], "2026-12-15")?.tipo === "feriado", "excepción feriado ese día");
// Feriado global pisa todo: > excepción `trabaja`, > excepción `libre`, > asignación.
check(resolverHorarioFecha(desde15, diasMartesJueves, [], ["2026-12-15"], "2026-12-15")?.tipo === "feriado", "feriado global");
check(
  resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-15", tipo: "trabaja", entrada: "08:00", salida: "12:00" }], ["2026-12-15"], "2026-12-15")?.tipo === "feriado",
  "feriado global pisa excepción trabaja",
);
check(resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-15", tipo: "libre" }], ["2026-12-15"], "2026-12-15")?.tipo === "feriado", "feriado global pisa excepción libre");
check(resolverHorarioFecha([], [], [], ["2026-12-15"], "2026-12-15")?.tipo === "feriado", "feriado global pisa todo");
// Precedencia `libre`/`feriado` > `trabaja` entre excepciones (una por fecha; verificar orden).
check(
  resolverHorarioFecha(desde15, diasMartesJueves, [{ fecha: "2026-12-15", tipo: "trabaja", entrada: "08:00", salida: "12:00" }, { fecha: "2026-12-16", tipo: "libre" }], [], "2026-12-15")?.tipo === "trabaja",
  "otras excepciones no interfieren",
);
// Otras personas no interfieren (datos ya filtrados por perfil; se ignora perfil_id si viene).
check(resolverHorarioFecha(desde15, diasMartesJueves, [{ perfil_id: "x", fecha: "2026-12-15", tipo: "libre" }], [], "2026-12-15")?.tipo === "libre", "excepción del día");
// Horario_id apunta a los días correctos cuando hay varios horarios.
check(
  (() => {
    const r = resolverHorarioFecha(
      [{ horario_id: 7, valid_from: "2026-12-15", valid_to: null }],
      [{ horario_id: 1, dia: 2, entrada: "01:00", salida: "02:00" }, { horario_id: 7, dia: 2, entrada: "09:00", salida: "13:00" }],
      [],
      [],
      "2026-12-15",
    );
    return r?.tipo === "trabaja" && r.entrada === "09:00" && r.salida === "13:00";
  })(),
  "los días son los del horario asignado",
);

// ---------- cumplimiento ----------
check(cumplimientoPct(600, 480) === 100, "cumplimientoPct(600,480)=100 tope");
check(cumplimientoPct(480, 480) === 100, "cumplimientoPct(480,480)=100");
check(cumplimientoPct(300, 480) === 63, "cumplimientoPct(300,480)=63 redondeado");
check(cumplimientoPct(1, 480) === 0, "cumplimientoPct(1,480)=0");
check(cumplimientoPct(0, 480) === 0, "cumplimientoPct(0,480)=0");
check(cumplimientoPct(480, 0) === null, "cumplimientoPct(x,0)=null");
check(cumplimientoPct(0, 0) === null, "cumplimientoPct(0,0)=null");
check(cumplimientoPct(600, 0) === null, "cumplimientoPct(600,0)=null");
check(cumplimientoPct(240, 480) === 50, "cumplimientoPct(240,480)=50");
check(cumplimientoPct(481, 480) === 100, "tope 100");
check(cumplimientoPct(300.4, 480) === 63, "redondea");

// `estadoDelDia`. Horario 8–16 (480 min esperados).
const horarioTrabaja = {
  tipo: "trabaja" as const,
  entrada: "08:00",
  salida: "16:00",
  tolerancia_llegada_min: 5,
  tolerancia_salida_min: 5,
  almuerzo: null,
  horario_id: 1,
};
const vista = (hhmm: string) => `${fecha}T${hhmm}-03:00`;
const baseDia = { horario: horarioTrabaja, minutos_total: 480, minutos_esperados: 480, primera_vista: vista("08:00"), ultima_vista: vista("16:00") };

check(estadoDelDia({ ...baseDia, feriado: true, libre: true, horario: null, minutos_total: 0 }) === "feriado", "prioridad: feriado");
check(estadoDelDia({ ...baseDia, libre: true, horario: null, minutos_total: 0 }) === "libre", "prioridad: libre");
check(estadoDelDia({ ...baseDia, horario: null, minutos_total: 0, minutos_esperados: 0, primera_vista: null, ultima_vista: null }) === "sin_horario", "sin_horario");
check(estadoDelDia({ ...baseDia, horario: null, minutos_total: 480, minutos_esperados: 480 }) === "sin_horario", "sin_horario no se pisa por minutos");
check(estadoDelDia({ ...baseDia, minutos_total: 0, primera_vista: null, ultima_vista: null }) === "ausente", "ausente");
check(estadoDelDia({ ...baseDia, minutos_total: 0, primera_vista: null, ultima_vista: null, feriado: true }) === "feriado", "feriado > ausente");
check(estadoDelDia({ ...baseDia, minutos_total: 0, primera_vista: null, ultima_vista: null, libre: true }) === "libre", "libre > ausente");
check(estadoDelDia({ ...baseDia, minutos_total: 0, primera_vista: null, ultima_vista: null, horario: { tipo: "feriado" } }) === "feriado", "horario feriado");
check(estadoDelDia({ ...baseDia, minutos_total: 0, primera_vista: null, ultima_vista: null, horario: { tipo: "libre" } }) === "libre", "horario libre");
check(estadoDelDia({ ...baseDia, minutos_total: 450, primera_vista: vista("08:05"), ultima_vista: vista("15:55") }) === "incompleto", "incompleto: 8–16, vistas 8:05/15:55, total 7h30");
check(estadoDelDia({ ...baseDia, primera_vista: vista("08:10") }) === "llegada_tarde", "llegada_tarde");
check(estadoDelDia({ ...baseDia, primera_vista: vista("08:05") }) === "a_tiempo", "llegada dentro de tolerancia");
check(estadoDelDia({ ...baseDia, primera_vista: vista("08:10"), ultima_vista: vista("15:50") }) === "llegada_tarde", "prioridad: llegada_tarde > salida_anticipada");
check(estadoDelDia({ ...baseDia, ultima_vista: vista("15:50") }) === "salida_anticipada", "salida_anticipada");
check(estadoDelDia({ ...baseDia, ultima_vista: vista("15:55") }) === "a_tiempo", "salida dentro de tolerancia");
check(estadoDelDia({ ...baseDia, primera_vista: vista("08:10"), minutos_total: 470 }) === "llegada_tarde", "llegada_tarde > incompleto");
check(estadoDelDia({ ...baseDia, ultima_vista: vista("15:50"), minutos_total: 470 }) === "salida_anticipada", "salida_anticipada > incompleto");
check(estadoDelDia({ ...baseDia, minutos_total: 470 }) === "incompleto", "incompleto si entró y salió en hora pero faltaron minutos");
check(estadoDelDia({ ...baseDia }) === "a_tiempo", "a_tiempo");
check(estadoDelDia({ ...baseDia, minutos_total: 600 }) === "a_tiempo", "minutos extra siguen a_tiempo (el exceso se ve en las horas reales)");
// Tolerancias no reducen los minutos esperados.
check(estadoDelDia({ ...baseDia, minutos_total: 479 }) === "incompleto", "tolerancia no reduce minutos esperados");

// `esTarde`.
check(esTarde(vista("08:10"), "08:00", 5) === true, "esTarde: +10 con tolerancia 5");
check(esTarde(vista("08:05"), "08:00", 5) === false, "esTarde: +5 con tolerancia 5 no");
check(esTarde(vista("08:00"), "08:00", 5) === false, "esTarde: puntual");
check(esTarde(vista("07:55"), "08:00", 5) === false, "esTarde: antes");
check(esTarde(vista("08:01"), "08:00", 0) === true, "esTarde: tolerancia 0");
check(esTarde(vista("08:00"), "08:00", 0) === false, "esTarde: tolerancia 0 puntual");
check(esTarde(null, "08:00", 5) === false, "esTarde sin primera vista");
// `salidaAnticipada`.
check(salidaAnticipada(vista("15:50"), "16:00", 5) === true, "salidaAnticipada: −10 con tolerancia 5");
check(salidaAnticipada(vista("15:55"), "16:00", 5) === false, "salidaAnticipada: −5 con tolerancia 5 no");
check(salidaAnticipada(vista("16:00"), "16:00", 5) === false, "salidaAnticipada: puntual");
check(salidaAnticipada(vista("16:05"), "16:00", 5) === false, "salidaAnticipada: después");
check(salidaAnticipada(vista("15:59"), "16:00", 0) === true, "salidaAnticipada: tolerancia 0");
check(salidaAnticipada(null, "16:00", 5) === false, "salidaAnticipada sin última vista");

// ---------- estadoVivo ----------
// Horario 14–22; a las 9:00 sin sesión → NO ausente (Review Focus 6).
const horario1422 = { ...horarioTrabaja, entrada: "14:00", salida: "22:00" };
const hoy = "2026-12-04";
const ahora9 = new Date(`${hoy}T09:00-03:00`);
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: horario1422 }) !== "ausente", "horario 14–22 a las 9 sin sesión no es ausente");
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: horario1422 }) === "fuera_horario", "horario 14–22 a las 9 sin sesión: fuera de horario");
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: null }) === "sin_horario", "sin horario → sin_horario, nunca ausente");
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: { tipo: "libre" } }) !== "ausente", "día libre no es ausente");
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: { tipo: "feriado" } }) !== "ausente", "feriado no es ausente");
check(estadoVivo({ sesion: null, ahora: ahora9, horarioHoy: horario1422 }) !== "ausente", "repite: no ausente");
// En horario + sin sesión que solape → ausente.
check(estadoVivo({ sesion: null, ahora: new Date(`${hoy}T15:00-03:00`), horarioHoy: horario1422 }) === "ausente", "en horario sin sesión → ausente");
// Sesión que NO solapa la ventana no evita el ausente.
check(
  estadoVivo({
    sesion: { started_at: `${hoy}T08:00-03:00`, ended_at: `${hoy}T09:00-03:00`, last_heartbeat_at: `${hoy}T09:00-03:00`, last_visible_at: `${hoy}T09:00-03:00` },
    ahora: new Date(`${hoy}T15:00-03:00`),
    horarioHoy: horario1422,
  }) === "ausente",
  "sesión que no solapa la ventana → ausente",
);
// Conectado / desconectado. Con el portal minimizado (sin pestaña visible) sigue conectado.
const ahoraCon = new Date(`${hoy}T15:00-03:00`);
const haceSegundos = (s: number) => new Date(ahoraCon.getTime() - s * 1000).toISOString();
const haceMinutos = (m: number) => new Date(ahoraCon.getTime() - m * 60_000).toISOString();

check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceSegundos(30) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "conectado: latido ≤120 s y visible <10 min",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(120), last_visible_at: haceSegundos(120) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "conectado: latido a los 120 s exactos",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(121), last_visible_at: haceMinutos(1) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "desconectado",
  "sesión con latido hace 121 s → desconectado",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceMinutos(11) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "minimizado hace 11 min con latido fresco → conectado",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceMinutos(9) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "visible hace 9 min → conectado",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceMinutos(10) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "minimizado hace 10 min con latido fresco → conectado",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: null }, ahora: ahoraCon, horarioHoy: horario1422 }) === "conectado",
  "nunca visible con latido fresco → conectado",
);
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: haceMinutos(1), last_heartbeat_at: haceSegundos(30), last_visible_at: haceSegundos(30) }, ahora: ahoraCon, horarioHoy: horario1422 }) === "desconectado",
  "sesión cerrada → desconectado",
);
check(estadoVivo({ sesion: null, ahora: ahoraCon, horarioHoy: null }) === "sin_horario", "sin sesión + sin horario");
// Sin horario de trabajo ese día (sin asignación de días, libre o feriado): si está conectado, figura conectado.
{
  const viva = { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceMinutos(20) };
  check(estadoVivo({ sesion: viva, ahora: ahoraCon, horarioHoy: null }) === "conectado", "sin horario y conectado (aunque minimizado) → conectado");
  check(estadoVivo({ sesion: viva, ahora: ahoraCon, horarioHoy: { tipo: "libre" } }) === "conectado", "día libre y conectado → conectado");
  check(estadoVivo({ sesion: viva, ahora: ahoraCon, horarioHoy: { tipo: "feriado" } }) === "conectado", "feriado y conectado → conectado");
  const vieja = { ...viva, last_heartbeat_at: haceSegundos(121) };
  check(estadoVivo({ sesion: vieja, ahora: ahoraCon, horarioHoy: null }) === "desconectado", "sin horario y sin latido hace 121 s → desconectado");
}
// Fuera de horario: conectado pero fuera de la ventana con tolerancias.
check(
  estadoVivo({ sesion: { started_at: `${hoy}T14:00-03:00`, ended_at: null, last_heartbeat_at: haceSegundos(30), last_visible_at: haceSegundos(30) }, ahora: ahora9, horarioHoy: horario1422 }) === "fuera_horario",
  "conectado pero fuera de la ventana con tolerancias",
);
// Dentro de la tolerancia de entrada: ya cuenta como en horario.
const haceSegundosRelativo = (ref: Date, s: number) => new Date(ref.getTime() - s * 1000).toISOString();
const conectadoReciente = (cuando: Date) => ({
  started_at: `${hoy}T14:00-03:00`,
  ended_at: null,
  last_heartbeat_at: haceSegundosRelativo(cuando, 30),
  last_visible_at: haceSegundosRelativo(cuando, 30),
});
check(
  estadoVivo({ sesion: conectadoReciente(new Date(`${hoy}T13:57-03:00`)), ahora: new Date(`${hoy}T13:57-03:00`), horarioHoy: horario1422 }) === "conectado",
  "dentro de tolerancia de llegada",
);
check(
  estadoVivo({ sesion: conectadoReciente(new Date(`${hoy}T13:50-03:00`)), ahora: new Date(`${hoy}T13:50-03:00`), horarioHoy: horario1422 }) === "fuera_horario",
  "fuera de tolerancia de llegada",
);
check(
  estadoVivo({ sesion: conectadoReciente(new Date(`${hoy}T22:03-03:00`)), ahora: new Date(`${hoy}T22:03-03:00`), horarioHoy: horario1422 }) === "conectado",
  "dentro de tolerancia de salida",
);
check(
  estadoVivo({ sesion: conectadoReciente(new Date(`${hoy}T22:10-03:00`)), ahora: new Date(`${hoy}T22:10-03:00`), horarioHoy: horario1422 }) === "fuera_horario",
  "fuera de tolerancia de salida",
);

// ---------- textos (voseo) ----------
check(NOMBRE_ESTADO_DIA.a_tiempo === "A tiempo", "nombre estado día");
check(NOMBRE_ESTADO_DIA.llegada_tarde === "Llegada tarde", "nombre llegada tarde");
check(NOMBRE_ESTADO_DIA.salida_anticipada === "Salida anticipada", "nombre salida anticipada");
check(NOMBRE_ESTADO_DIA.incompleto === "Incompleto", "nombre incompleto");
check(NOMBRE_ESTADO_DIA.feriado === "Feriado" && NOMBRE_ESTADO_DIA.libre === "Día libre", "nombre feriado/libre");
check(NOMBRE_ESTADO_DIA.sin_horario === "Sin horario" && NOMBRE_ESTADO_DIA.ausente === "Ausente", "nombre sin horario/ausente");
check(NOMBRE_ESTADO_VIVO.conectado === "Conectado", "nombre conectado");
check(!("inactivo" in NOMBRE_ESTADO_VIVO), "el estado en vivo ya no tiene Inactivo");
check(NOMBRE_ESTADO_VIVO.desconectado === "Desconectado", "nombre desconectado");
check(NOMBRE_ESTADO_VIVO.fuera_horario === "Fuera de horario", "nombre fuera de horario");
check(NOMBRE_ESTADO_VIVO.sin_horario === "Sin horario", "nombre vivo sin horario");
check(NOMBRE_ESTADO_VIVO.ausente === "Ausente hoy", "nombre vivo ausente");
check(typeof TEXTOS.avisoPrivacidad === "string" && TEXTOS.avisoPrivacidad.length > 0, "aviso de privacidad");
check(TEXTOS.avisoPrivacidad.includes("administradores") && TEXTOS.avisoPrivacidad.includes("jornada"), "aviso: horario y ubicación aproximada visibles para administradores durante la jornada");
check(TEXTOS.cumplimientoSinEsperado === "—", "sin esperados: —");

// ---------- pestanas (multi-pestaña; storage inyectado; sin BroadcastChannel acá) ----------
// Storage falso en memoria con la misma interfaz mínima que localStorage.
function almacenFalso() {
  const datos = new Map<string, string>();
  return {
    datos,
    getItem: (clave: string) => datos.get(clave) ?? null,
    setItem: (clave: string, valor: string) => {
      datos.set(clave, valor);
    },
    removeItem: (clave: string) => {
      datos.delete(clave);
    },
  };
}

// Dos pestañas compartiendo storage: solo una es líder.
const dosPestanas = almacenFalso();
check(decidirLider(dosPestanas, "pestana-a", 1_000) === true, "pestanas: primera es líder");
check(decidirLider(dosPestanas, "pestana-b", 1_000) === false, "pestanas: segunda no es líder");
check(decidirLider(dosPestanas, "pestana-a", 1_500) === true, "pestanas: líder sigue siendo uno");
check(decidirLider(dosPestanas, "pestana-b", 2_000) === false, "pestanas: sigue habiendo un solo líder");
check(!esUltimaPestana(dosPestanas, "pestana-a") && !esUltimaPestana(dosPestanas, "pestana-b"), "pestanas: con dos, ninguna es la última");

// Al irse el líder, el otro asume.
removerPestana(dosPestanas, "pestana-a");
check(decidirLider(dosPestanas, "pestana-b", 2_500) === true, "pestanas: al irse el líder, el otro asume");
check(esUltimaPestana(dosPestanas, "pestana-b") === true, "pestanas: contador en 1 → última pestaña");

// `esUltimaPestana` verdadero SOLO con el contador en 1 (y la pestaña en la lista).
const contadorUno = almacenFalso();
check(esUltimaPestana(contadorUno, "sola") === false, "pestanas: contador 0 no es última");
decidirLider(contadorUno, "sola", 3_000);
check(esUltimaPestana(contadorUno, "sola") === true, "pestanas: contador 1 + la pestaña → última");
check(esUltimaPestana(contadorUno, "otra") === false, "pestanas: contador 1 pero id ajeno → no");
decidirLider(contadorUno, "otra", 3_000);
check(esUltimaPestana(contadorUno, "sola") === false, "pestanas: contador 2 → no es última");
removerPestana(contadorUno, "sola");
check(esUltimaPestana(contadorUno, "otra") === true, "pestanas: sacar una → vuelve a ser última");
removerPestana(contadorUno, "otra");
check(esUltimaPestana(contadorUno, "otra") === false, "pestanas: contador 0 de nuevo");

// Si se va el líder sin avisar, su marca vence y otro toma el liderazgo.
const huerfana = almacenFalso();
check(decidirLider(huerfana, "pestana-a", 10_000) === true, "pestanas: líder inicial");
check(decidirLider(huerfana, "pestana-b", 10_100) === false, "pestanas: segunda espera");
check(decidirLider(huerfana, "pestana-b", 10_100 + 120_000) === true, "pestanas: marca vencida cede el liderazgo");

// Storage corrupto no rompe: se trata como si no hubiera registro.
const roto = almacenFalso();
roto.setItem("presencia.pestanas", "no-es-json{");
check(decidirLider(roto, "sola", 20_000) === true, "pestanas: json corrupto se renueva");

// Regresión (review Task 4): eventos `storage` / BroadcastChannel NO renuevan
// marcas. Dos pestañas alternando checks read-only + writes previos no generan
// ping-pong indefinido; el registro queda IDÉNTICO y no hay escrituras nuevas.
const pingPong = almacenFalso();
pingPong.setItem(CLAVE_PESTANAS, JSON.stringify({ "pestana-a": 1_000, "pestana-b": 1_001 }));
const setItemOriginal = pingPong.setItem;
let escrituras = 0;
pingPong.setItem = (clave: string, valor: string) => {
  escrituras++;
  setItemOriginal(clave, valor);
};
const registroAntes = pingPong.datos.get(CLAVE_PESTANAS);
let resultadosLider = true;
for (let i = 0; i < 50; i++) {
  const id = i % 2 === 0 ? "pestana-a" : "pestana-b";
  resultadosLider = resultadosLider && esLider(pingPong, id) === (id === "pestana-a");
}
check(resultadosLider, "ping-pong read-only checks: líder estable sin cambiar registro");
check(escrituras === 0, "ping-pong: ninguna escritura desde eventos read-only");
check(registroAntes === pingPong.datos.get(CLAVE_PESTANAS), "ping-pong: registro queda idéntico");
check(esLider(pingPong, "pestana-b") === false, "esLider no escribe ni poda");
check(esLider(almacenFalso(), "pestana-a") === false, "esLider sin registro → false");

// ---------- validarHorarioForm (Task 5: formulario de horarios) ----------
const { validarHorarioForm } = await import("../../src/lib/presencia/horario-fecha");

const baseHorarioForm = {
  nombre: "Jornada 8 h",
  toleranciaLlegadaMin: 0,
  toleranciaSalidaMin: 0,
  almuerzoDesde: null as string | null,
  almuerzoHasta: null as string | null,
  descontarAlmuerzo: false,
  dias: [{ dia: 1, entrada: "09:00", salida: "18:00" }],
  desde: "" as string, // fecha de asignación; vacía = no asignar
};

check(validarHorarioForm(baseHorarioForm) === null, "validarHorarioForm: formulario válido");
check(validarHorarioForm({ ...baseHorarioForm, nombre: "" }) === "nombre_invalido", "validarHorarioForm: nombre vacío");
check(validarHorarioForm({ ...baseHorarioForm, nombre: "   " }) === "nombre_invalido", "validarHorarioForm: nombre solo espacios");
check(validarHorarioForm({ ...baseHorarioForm, nombre: "x".repeat(81) }) === "nombre_invalido", "validarHorarioForm: nombre largo");

check(
  validarHorarioForm({ ...baseHorarioForm, dias: [{ dia: 1, entrada: "09:00", salida: "09:00" }] }) === "salida_no_mayor",
  "validarHorarioForm: salida == entrada",
);
check(
  validarHorarioForm({ ...baseHorarioForm, dias: [{ dia: 1, entrada: "09:00", salida: "08:30" }] }) === "salida_no_mayor",
  "validarHorarioForm: salida < entrada",
);
check(
  validarHorarioForm({ ...baseHorarioForm, dias: [{ dia: 8, entrada: "09:00", salida: "18:00" }] }) === "dia_invalido",
  "validarHorarioForm: día fuera de 1–7",
);
check(
  validarHorarioForm({ ...baseHorarioForm, dias: [{ dia: 1, entrada: "no", salida: "18:00" }] }) === "dia_invalido",
  "validarHorarioForm: entrada inválida",
);

check(validarHorarioForm({ ...baseHorarioForm, toleranciaLlegadaMin: -1 }) === "tolerancia_invalida", "validarHorarioForm: tolerancia llegada negativa");
check(validarHorarioForm({ ...baseHorarioForm, toleranciaSalidaMin: -5 }) === "tolerancia_invalida", "validarHorarioForm: tolerancia salida negativa");
check(validarHorarioForm({ ...baseHorarioForm, toleranciaLlegadaMin: 1.5 }) === "tolerancia_invalida", "validarHorarioForm: tolerancia no entera");
check(validarHorarioForm({ ...baseHorarioForm, toleranciaSalidaMin: Number.NaN }) === "tolerancia_invalida", "validarHorarioForm: tolerancia NaN");

check(validarHorarioForm({ ...baseHorarioForm, desde: "no-es-fecha" }) === "fecha_invalida", "validarHorarioForm: fecha de asignación inválida");
check(validarHorarioForm({ ...baseHorarioForm, desde: "2026-13-01" }) === "fecha_invalida", "validarHorarioForm: mes inválido");
check(validarHorarioForm({ ...baseHorarioForm, desde: "2026-12-32" }) === "fecha_invalida", "validarHorarioForm: día inválido");
check(validarHorarioForm({ ...baseHorarioForm, desde: "2026-12-4" }) === "fecha_invalida", "validarHorarioForm: formato AAAA-MM-DD");
check(validarHorarioForm({ ...baseHorarioForm, desde: "2026-12-10" }) === null, "validarHorarioForm: fecha de asignación válida");
check(validarHorarioForm({ ...baseHorarioForm, desde: "2026-12-10", dias: [] }) === null, "validarHorarioForm: sin días");

check(validarHorarioForm({ ...baseHorarioForm, almuerzoDesde: "12:00" }) === "almuerzo_invalido", "validarHorarioForm: almuerzo incompleto");
check(validarHorarioForm({ ...baseHorarioForm, almuerzoDesde: "12:00", almuerzoHasta: "12:00" }) === "almuerzo_invalido", "validarHorarioForm: almuerzo salida == entrada");
check(validarHorarioForm({ ...baseHorarioForm, almuerzoDesde: "13:00", almuerzoHasta: "12:00" }) === "almuerzo_invalido", "validarHorarioForm: almuerzo invertido");
check(validarHorarioForm({ ...baseHorarioForm, almuerzoDesde: "12:00", almuerzoHasta: "12:30" }) === null, "validarHorarioForm: almuerzo válido");

// ---------- materializar (Task 6: días cerrados → presencia_diaria) ----------
const { materializar, limitarInicioConRetencion } = await import("../../src/lib/presencia/materializar");
import type { HorarioDelDia } from "../../src/lib/presencia/tipos";

const horarioMat816 = {
  tipo: "trabaja" as const,
  entrada: "08:00",
  salida: "16:00",
  tolerancia_llegada_min: 5,
  tolerancia_salida_min: 5,
  almuerzo: null,
  horario_id: 1,
};
const fechaMat = "2026-12-04"; // viernes
const conHorario = (fechasLista: string[], horario: HorarioDelDia | null) =>
  Object.fromEntries(fechasLista.map((f) => [f, horario])) as Record<string, HorarioDelDia | null>;
const vistaMat = (fechaStr: string, hhmm: string) => `${fechaStr}T${hhmm}-03:00`;

// Sesión que cruza medianoche reparte minutos por día.
{
  const f4 = fechaMat;
  const f5 = "2026-12-05";
  const filas = materializar(
    [{ started_at: `${f4}T23:30-03:00`, ended_at: `${f5}T00:30-03:00`, perfil_id: "p1" }],
    conHorario([f4, f5], null),
    [f4, f5],
    new Date(`${f5}T01:00-03:00`),
  );
  const d4 = filas.find((x) => x.fecha === f4);
  const d5 = filas.find((x) => x.fecha === f5);
  check(Boolean(d4 && d5), "materializar: cruce de medianoche, una fila por día");
  check(Math.abs((d4?.minutos_total ?? -1) - 30) < 1e-9, "materializar: 30 min del primer día");
  check(Math.abs((d5?.minutos_total ?? -1) - 30) < 1e-9, "materializar: 30 min del segundo día");
  check(d4?.perfil_id === "p1" && d5?.perfil_id === "p1", "materializar: perfil_id se conserva");
}

// Dos dispositivos solapados no duplican.
{
  const sesiones = [
    { started_at: vistaMat(fechaMat, "08:00"), ended_at: vistaMat(fechaMat, "12:00") },
    { started_at: vistaMat(fechaMat, "09:00"), ended_at: vistaMat(fechaMat, "13:00") },
  ];
  const filas = materializar(sesiones, conHorario([fechaMat], horarioMat816), [fechaMat], new Date(vistaMat(fechaMat, "17:00")));
  const dia = filas.find((x) => x.fecha === fechaMat);
  check(Math.abs((dia?.minutos_total ?? -1) - 300) < 1e-9, "materializar: solapados no duplican (300 min, no 480)");
  check(dia?.primera_vista === new Date(vistaMat(fechaMat, "08:00")).toISOString(), "materializar: primera vista");
  check(dia?.ultima_vista === new Date(vistaMat(fechaMat, "13:00")).toISOString(), "materializar: última vista");
}

// Almuerzo por solapamiento real.
{
  const horarioConAlmuerzo = { ...horarioMat816, almuerzo: { desde: "12:00", hasta: "12:30", descontar: true } };
  // sesión 8–13: se descuentan 30 min reales de almuerzo; esperados 450; % 100; estado a tiempo se verifica aparte.
  const filas = materializar(
    [{ started_at: vistaMat(fechaMat, "08:00"), ended_at: vistaMat(fechaMat, "13:00") }],
    conHorario([fechaMat], horarioConAlmuerzo),
    [fechaMat],
    new Date(vistaMat(fechaMat, "17:00")),
  );
  const dia = filas.find((x) => x.fecha === fechaMat);
  check(Math.abs((dia?.minutos_total ?? -1) - 270) < 1e-9, "materializar: almuerzo 8–13 descuenta 30 reales");
  check(Math.abs((dia?.minutos_esperados ?? -1) - 450) < 1e-9, "materializar: esperados restan la franja si se descuenta");
  // sesión 8–12:10: se descuentan solo 10 min reales; sin topearse a 30.
  const filas10 = materializar(
    [{ started_at: vistaMat(fechaMat, "08:00"), ended_at: vistaMat(fechaMat, "12:10") }],
    conHorario([fechaMat], horarioConAlmuerzo),
    [fechaMat],
    new Date(vistaMat(fechaMat, "17:00")),
  );
  check(Math.abs((filas10.find((x) => x.fecha === fechaMat)?.minutos_total ?? -1) - 240) < 1e-9, "materializar: almuerzo 8–12:10 descuenta 10 reales");
}

// Estado y % de un día completo.
{
  const horarioConAlmuerzo = { ...horarioMat816, almuerzo: { desde: "12:00", hasta: "12:30", descontar: true } };
  const filas = materializar(
    [{ started_at: vistaMat(fechaMat, "08:00"), ended_at: vistaMat(fechaMat, "16:00") }],
    conHorario([fechaMat], horarioConAlmuerzo),
    [fechaMat],
    new Date(vistaMat(fechaMat, "17:00")),
  );
  const dia = filas.find((x) => x.fecha === fechaMat);
  check(dia?.estado === "a_tiempo", "materializar: día completo → a_tiempo");
  check(dia?.cumplimiento_pct === 100, "materializar: día completo → 100 %");
  check(Math.abs((dia?.minutos_total ?? -1) - 450) < 1e-9, "materializar: reales del día completo");
  check(Math.abs((dia?.minutos_esperados ?? -1) - 450) < 1e-9, "materializar: esperados del día completo");
}

// Días sin sesiones: ausente / sin_horario / feriado / libre; excepción `libre` → `libre`.
check(
  materializar([], conHorario([fechaMat], horarioMat816), [fechaMat], new Date(vistaMat(fechaMat, "17:00")))[0]?.estado === "ausente",
  "materializar: día con horario sin sesión → ausente",
);
check(
  materializar([], conHorario([fechaMat], null), [fechaMat], new Date(vistaMat(fechaMat, "17:00")))[0]?.estado === "sin_horario",
  "materializar: día sin horario sin sesión → sin_horario",
);
check(
  materializar([], conHorario([fechaMat], { tipo: "feriado" }), [fechaMat], new Date(vistaMat(fechaMat, "17:00")))[0]?.estado === "feriado",
  "materializar: feriado → feriado",
);
{
  const filas = materializar([], conHorario([fechaMat], { tipo: "libre" }), [fechaMat], new Date(vistaMat(fechaMat, "17:00")));
  const dia = filas.find((x) => x.fecha === fechaMat);
  check(dia?.estado === "libre", "materializar: excepción libre → libre");
  check(dia?.cumplimiento_pct === null && dia?.minutos_esperados === 0, "materializar: libre sin esperados ni %");
  check(dia?.minutos_total === 0, "materializar: libre sin minutos");
}

// Sesión abierta: materializada hasta `ahora`, solo si la fecha es hoy.
{
  const ahora = new Date("2026-12-04T10:30-03:00"); // hoy (AR) = 2026-12-04
  const hoyStr = hoyEnZona(ahora);
  const ayerStr = "2026-12-03";
  const abierta = [{ started_at: `${hoyStr}T08:00-03:00`, ended_at: null }];
  const filasHoy = materializar(abierta, conHorario([hoyStr], horarioMat816), [hoyStr], ahora);
  const diaHoy = filasHoy.find((x) => x.fecha === hoyStr);
  check(Math.abs((diaHoy?.minutos_total ?? -1) - 150) < 1e-9, "materializar: sesión abierta hoy, hasta ahora");
  check(diaHoy?.ultima_vista === ahora.toISOString(), "materializar: última vista de sesión abierta = ahora");
  // Fecha no hoy + sesión abierta hoy: no inventa minutos para otro día.
  const filasOtraFecha = materializar(abierta, conHorario([ayerStr], horarioMat816), [ayerStr], ahora);
  check((filasOtraFecha.find((x) => x.fecha === ayerStr)?.minutos_total ?? -1) === 0, "materializar: sesión abierta no materializa otro día");
}

// ---------- Retención: días cerrados pendientes no fabrican ausentes antiguos ----------
{
  const hoyRetencion = "2026-12-07";
  const limiteRetencion = fechas.sumarDiasISO(hoyRetencion, -90);
  const validFrom = fechas.sumarDiasISO(hoyRetencion, -200); // asignación más vieja que la retención
  const pendientesDesde = limitarInicioConRetencion(validFrom, hoyRetencion);
  check(pendientesDesde === limiteRetencion, "materializar pendiente: asignación valid_from hoy-200 corta a hoy-90");
  check(pendientesDesde === fechas.sumarDiasISO(hoyRetencion, -90), "materializar pendiente: rango empieza en hoy-90, no valid_from");
  check(limitarInicioConRetencion(fechas.sumarDiasISO(hoyRetencion, -30), hoyRetencion) === fechas.sumarDiasISO(hoyRetencion, -30), "materializar pendiente: dentro de 90 días no se mueve");
  check(limitarInicioConRetencion(fechas.sumarDiasISO(hoyRetencion, -90), hoyRetencion) === limiteRetencion, "materializar pendiente: borde hoy-90 inclusive");
}

// ---------- Task 7: alertasDe (A1 / A2, puras; SPEC §6 + Review Focus 5) ----------
// Fechas inventadas. La ventana del día es 08:00–17:00 con tolerancia de
// llegada `tol`, sin tolerancia de salida ni almuerzo. Zona America/Argentina/Buenos_Aires.
{
  const { alertasDe } = await import("../../src/lib/presencia/alertas");
  type Alerta = { perfil_id: string; perfil_nombre: string; tipo: string; codigo?: string; mensaje?: string };
  const fechaAlertas = "2026-12-07"; // lunes
  const entradaMs = fechas.zonedDateTimeToUtc(fechaAlertas, "08:00");
  const minDesdeEntrada = (min: number) => new Date(entradaMs + min * 60_000);

  function horarioAlertas(toleranciaLlegada = 0, extra: Record<string, unknown> = {}) {
    return {
      tipo: "trabaja",
      entrada: "08:00",
      salida: "17:00",
      tolerancia_llegada_min: toleranciaLlegada,
      tolerancia_salida_min: 0,
      almuerzo: null,
      horario_id: 1,
      ...extra,
    };
  }

  function listaFila(over: Record<string, unknown> = {}) {
    return [
      {
        perfil_id: "p1",
        nombre: "Persona Uno",
        usuario: "emp.uno",
        area: null,
        estado: "ausente",
        horario: horarioAlertas(0),
        sesion: null,
        sesiones: [],
        ...over,
      },
    ];
  }

  const esA1 = (alertas: Alerta[]) => alertas.some((a) => a.tipo === "A1");
  const esA2 = (alertas: Alerta[]) => alertas.some((a) => a.tipo === "A2");

  // ---- A1: `entrada + max(15 min, tolerancia_llegada)`, nunca suma ambos ----
  for (const tol of [0, 10, 20]) {
    const umbral = Math.max(15, tol);
    const horario = horarioAlertas(tol);
    const antes = minDesdeEntrada(umbral - 1);
    const justo = minDesdeEntrada(umbral);
    const pasado = minDesdeEntrada(umbral + 1);

    check(!esA1(alertasDe(listaFila({ horario }), antes)), `A1 tol=${tol}: no antes de entrada+max(15,tol)`);
    check(esA1(alertasDe(listaFila({ horario }), justo)), `A1 tol=${tol}: dispara en entrada+max(15,tol)`);
    check(esA1(alertasDe(listaFila({ horario }), pasado)), `A1 tol=${tol}: sigue disparado después del umbral`);
    // El umbral es max(15, tol), nunca `entrada + 15 + tolerancia`.
    if (tol > 15) {
      check(!esA1(alertasDe(listaFila({ horario }), minDesdeEntrada(15))), `A1 tol=${tol}: no en entrada+15`);
      check(esA1(alertasDe(listaFila({ horario }), minDesdeEntrada(tol))), `A1 tol=${tol}: sí en entrada+tol`);
    }
  }

  // ---- A1: no dispara si hay sesión que solapa la ventana ----
  {
    const horario = horarioAlertas(0);
    const ahora = minDesdeEntrada(30);
    const sesionSolapa = {
      started_at: minDesdeEntrada(5).toISOString(),
      ended_at: minDesdeEntrada(45).toISOString(),
      last_heartbeat_at: minDesdeEntrada(45).toISOString(),
    };
    check(
      !esA1(alertasDe(listaFila({ horario, sesiones: [sesionSolapa], sesion: sesionSolapa, estado: "desconectado" }), ahora)),
      "A1 no dispara con sesión que solapa la ventana",
    );
    // Sesión abierta que arrancó antes de la entrada también solapa.
    const sesionAbierta = { started_at: minDesdeEntrada(-10).toISOString(), ended_at: null, last_heartbeat_at: ahora.toISOString() };
    check(!esA1(alertasDe(listaFila({ horario, sesiones: [], sesion: sesionAbierta, estado: "conectado" }), ahora)), "A1 no dispara con sesión abierta");
    // Sesión de ayer no solapa hoy.
    const sesionAyer = { started_at: minDesdeEntrada(-60 * 24).toISOString(), ended_at: minDesdeEntrada(-60 * 24 + 60).toISOString() };
    check(esA1(alertasDe(listaFila({ horario, sesiones: [sesionAyer], sesion: sesionAyer, estado: "ausente" }), ahora)), "A1 sí dispara si la última sesión no es de hoy");
  }

  // ---- A1 nunca para fuera_horario / sin_horario / libre / feriado / sin horario ----
  {
    const ahora = minDesdeEntrada(30); // ya pasó entrada + max(15, tol); dentro de la ventana
    check(!esA1(alertasDe(listaFila({ horario: horarioAlertas(0), estado: "fuera_horario" }), ahora)), "A1 nunca para `fuera_horario`");
    check(!esA1(alertasDe(listaFila({ horario: null, estado: "sin_horario" }), ahora)), "A1 nunca para `sin_horario`");
    check(!esA1(alertasDe(listaFila({ horario: { tipo: "libre" }, estado: "fuera_horario" }), ahora)), "A1 nunca en día libre");
    check(!esA1(alertasDe(listaFila({ horario: { tipo: "feriado" }, estado: "fuera_horario" }), ahora)), "A1 nunca en feriado");
    check(!esA1(alertasDe(listaFila({ horario: null, estado: "sin_horario" }), ahora)), "A1 nunca sin horario");
  }

  // ---- Fuera de horario → sin alertas (A1 y A2) ----
  {
    const horario = horarioAlertas(0);
    // antes de la entrada
    check(alertasDe(listaFila({ horario }), minDesdeEntrada(-30)).length === 0, "fuera de horario (antes): sin alertas");
    // después de la salida
    check(alertasDe(listaFila({ horario, estado: "fuera_horario" }), minDesdeEntrada(10 * 60)).length === 0, "fuera de horario (después): sin alertas");
    // fuera de horario con sesión vieja sin latido
    const sesionVieja = { started_at: minDesdeEntrada(30).toISOString(), last_heartbeat_at: minDesdeEntrada(30).toISOString(), ended_at: minDesdeEntrada(30).toISOString() };
    check(alertasDe(listaFila({ horario, sesiones: [sesionVieja], sesion: sesionVieja, estado: "desconectado" }), minDesdeEntrada(10 * 60)).length === 0, "fuera de horario: sin A1 ni A2");
  }

  // ---- A2: conectado hoy, dentro de ventana, >30 min sin latido ----
  {
    const horario = horarioAlertas(0);
    const ahora = minDesdeEntrada(120); // dentro de la ventana
    const conUltimoLatido = (minSinLatido: number, over: Record<string, unknown> = {}) => {
      const ahoraMs = ahora.getTime();
      const ultimo = new Date(ahoraMs - minSinLatido * 60_000).toISOString();
      const sesion = {
        started_at: minDesdeEntrada(60).toISOString(),
        ended_at: ultimo,
        last_heartbeat_at: ultimo,
        ...over,
      };
      return listaFila({ horario, sesion, sesiones: [sesion], estado: "desconectado" });
    };

    check(!esA2(alertasDe(conUltimoLatido(29), ahora)), "A2 no a los 29 min sin latido");
    check(esA2(alertasDe(conUltimoLatido(31), ahora)), "A2 a los 31 min sin latido");
    check(!esA2(alertasDe(conUltimoLatido(30), ahora)), "A2 no exactamente a los 30 min (exige >30)");
    // Con latido reciente no.
    check(!esA2(alertasDe(conUltimoLatido(2), ahora)), "A2 no con latido reciente");
  }

  // A2 exige sesión hoy + dentro de ventana + horario `trabaja`.
  {
    const horario = horarioAlertas(0);
    const ahora = minDesdeEntrada(120);
    const ayer = {
      started_at: minDesdeEntrada(60 - 24 * 60).toISOString(),
      last_heartbeat_at: new Date(ahora.getTime() - 31 * 60_000 - 24 * 3600_000).toISOString(),
      ended_at: new Date(ahora.getTime() - 31 * 60_000 - 24 * 3600_000).toISOString(),
    };
    check(!esA2(alertasDe(listaFila({ horario, sesion: ayer, sesiones: [ayer], estado: "desconectado" }), ahora)), "A2 no si la sesión no es de hoy");
    check(!esA2(alertasDe(listaFila({ horario: null, sesion: ayer, sesiones: [], estado: "sin_horario" }), ahora)), "A2 no sin horario");
    check(!esA2(alertasDe(listaFila({ horario: { tipo: "libre" }, sesion: ayer, sesiones: [], estado: "fuera_horario" }), ahora)), "A2 no en día libre");
  }

  // Sin horario / fuera de horario nunca; horario libre/feriado nunca.
  {
    const ahora = minDesdeEntrada(120);
    check(alertasDe(listaFila({ horario: null, estado: "sin_horario" }), ahora).length === 0, "sin horario: sin alertas");
    check(alertasDe(listaFila({ horario: horarioAlertas(0), estado: "fuera_horario" }), minDesdeEntrada(-30)).length === 0, "fuera de horario real: sin alertas");
  }

  // Campos de salida: tipo + perfil + nombre + mensaje legible.
  {
    const horario = horarioAlertas(0);
    const ahora = minDesdeEntrada(30);
    const salida = alertasDe(listaFila({ horario, perfil_id: "p9", nombre: "Persona Nueve" }), ahora);
    const a1 = salida.find((a) => a.tipo === "A1");
    check(Boolean(a1), "A1 presente");
    check(a1?.perfil_id === "p9", "A1 lleva perfil_id");
    check(a1?.perfil_nombre === "Persona Nueve", "A1 lleva perfil_nombre");
    check(typeof a1?.mensaje === "string" && (a1?.mensaje.length ?? 0) > 0, "A1 lleva mensaje");
  }
}

// ---------- Task 8: ubicación por IP ----------
{
  const { ipDePeticion } = await import("../../src/lib/presencia/ip");
  check(ipDePeticion(new Headers()) === null, "ipDePeticion vacío → null");
  check(ipDePeticion(new Headers({ "x-vercel-forwarded-for": "192.0.2.1" })) === "192.0.2.1", "ipDePeticion header de Vercel");
  check(
    ipDePeticion(new Headers({ "x-forwarded-for": "192.0.2.1, 192.0.2.2, 192.0.2.3" })) === "192.0.2.1",
    "ipDePeticion x-forwarded-for con varias IPs toma la primera",
  );
  check(ipDePeticion(new Headers({ "x-forwarded-for": "" })) === null, "ipDePeticion x-forwarded-for vacío → null");
  check(ipDePeticion(new Headers({ "x-forwarded-for": "127.0.0.1" })) === null, "ipDePeticion local 127.0.0.1 → null");
  check(ipDePeticion(new Headers({ "x-forwarded-for": "::1" })) === null, "ipDePeticion local ::1 → null");
}

// cacheTTL
{
  const { cacheVigente, TTL_CACHE_IP_MS } = await import("../../src/lib/presencia/ip");
  const ahora = Date.parse("2026-12-07T12:00:00.000Z");
  check(TTL_CACHE_IP_MS === 24 * 60 * 60 * 1000, "TTL caché IP = 24 h");
  check(cacheVigente(new Date(ahora - 60_000).toISOString(), ahora), "caché IP vigente con 1 min");
  check(cacheVigente(new Date(ahora - 23 * 60 * 60 * 1000).toISOString(), ahora), "caché IP vigente con 23 h");
  check(!cacheVigente(new Date(ahora - 24 * 60 * 60 * 1000).toISOString(), ahora), "caché IP vence a las 24 h");
  check(!cacheVigente(new Date(ahora - 25 * 60 * 60 * 1000).toISOString(), ahora), "caché IP vencido con 25 h");
  check(!cacheVigente(null, ahora), "caché IP sin consultado_en → no vigente");
  check(!cacheVigente("no-es-fecha", ahora), "caché IP fecha inválida → no vigente");
}

// fallbackOrdering
{
  const { resolverConFallback } = await import("../../src/lib/presencia/ip");
  const cache = { ciudad: "Ciudad Caché", provincia: null, pais: "Argentina", lat: -34, lng: -58 };
  const remoto = { ciudad: "Ciudad Remota", provincia: null, pais: "Argentina", lat: -31, lng: -64 };
  let remotoLlamado = false;
  let guardadoLlamado = false;

  const desdeCache = await resolverConFallback(
    async () => cache,
    async () => {
      remotoLlamado = true;
      return remoto;
    },
    async () => {
      guardadoLlamado = true;
    },
  );
  check(JSON.stringify(desdeCache) === JSON.stringify(cache), "fallback: caché vigente gana");
  check(!remotoLlamado, "fallback: con caché no se llama remoto");
  check(!guardadoLlamado, "fallback: con caché no se guarda remoto");

  remotoLlamado = false;
  guardadoLlamado = false;
  const desdeRemoto = await resolverConFallback(
    async () => null,
    async () => {
      remotoLlamado = true;
      return remoto;
    },
    async () => {
      guardadoLlamado = true;
    },
  );
  check(JSON.stringify(desdeRemoto) === JSON.stringify(remoto), "fallback: sin caché usa remoto");
  check(remotoLlamado, "fallback: sin caché llama remoto");
  check(guardadoLlamado, "fallback: remoto exitoso se cachea");

  check(
    (await resolverConFallback(async () => null, async () => null)) === null,
    "fallback: sin caché ni remoto → null",
  );
  check(
    (await resolverConFallback(
      async () => {
        throw new Error("cache");
      },
      async () => remoto,
    )) !== null,
    "fallback: error de caché no impide remoto",
  );
  check(
    (await resolverConFallback(async () => null, async () => {
      throw new Error("remoto");
    })) === null,
    "fallback: error remoto → null",
  );
}

// ipapi.co parsing
{
  const { ubicacionDesdeIpapi } = await import("../../src/lib/presencia/ip");
  const parsed = ubicacionDesdeIpapi({
    city: "Buenos Aires",
    region: "Buenos Aires",
    country_name: "Argentina",
    latitude: -34.6,
    longitude: -58.38,
  });
  check(parsed?.ciudad === "Buenos Aires", "ipapi city → ciudad");
  check(parsed?.provincia === "Buenos Aires", "ipapi region → provincia");
  check(parsed?.pais === "Argentina", "ipapi country_name → pais");
  check(parsed?.lat === -34.6 && parsed?.lng === -58.38, "ipapi latitude/longitude");
  check(ubicacionDesdeIpapi({ error: true, reason: "x" }) === null, "ipapi error → null");
  check(ubicacionDesdeIpapi(null) === null, "ipapi null → null");
}

// ---------- Final review F2: una sesión abierta sin latidos no cuenta el hueco ----------
{
  const ahora = new Date("2026-12-05T04:00:00.000Z"); // 01:00 AR del 5/12
  const abiertaStale = [{
    started_at: "2026-12-05T02:30:00.000Z", // 23:30 AR del 4/12
    ended_at: null,
    last_heartbeat_at: "2026-12-05T02:45:00.000Z", // 23:45 AR; hace 75 min
  }];
  const piezas = cortarPorDia(abiertaStale, ahora, { respetarUltimoLatido: true });
  check(piezas.length === 1 && piezas[0]?.fecha === "2026-12-04", "F2: abierta stale no cruza a medianoche sin latidos");
  check(Math.abs((piezas[0]?.minutos ?? -1) - 15) < 1e-9, "F2: abierta stale se topa en last_heartbeat_at (15 min)");
  const filasStale = materializar(
    abiertaStale,
    conHorario(["2026-12-04", "2026-12-05"], null),
    ["2026-12-04", "2026-12-05"],
    ahora,
  );
  check(Math.abs((filasStale.find((f) => f.fecha === "2026-12-04")?.minutos_total ?? -1) - 15) < 1e-9, "F2: materializar toma el mismo tope stale");
  check((filasStale.find((f) => f.fecha === "2026-12-05")?.minutos_total ?? -1) === 0, "F2: materializar no inventa horas del día siguiente");

  const fresca = cortarPorDia([{
    started_at: "2026-12-05T03:00:00.000Z",
    ended_at: null,
    last_heartbeat_at: "2026-12-05T03:59:00.000Z",
  }], ahora, { respetarUltimoLatido: true });
  check(fresca.length === 1 && Math.abs(fresca[0].minutos - 60) < 1e-9, "F2: abierta con latido fresco cuenta hasta ahora");
}

// ---------- Final review F3: estado de un día todavía en curso ----------
{
  const fechaEnCurso = "2026-12-08";
  const horarioTarde = {
    ...horarioMat816,
    entrada: "14:00",
    salida: "22:00",
  };
  const antesDeEntrada = materializar(
    [],
    conHorario([fechaEnCurso], horarioTarde),
    [fechaEnCurso],
    new Date(`${fechaEnCurso}T09:00-03:00`),
  );
  check(antesDeEntrada[0]?.estado !== "ausente", "F3: horario 14–22 a las 09:00 todavía no es ausente");

  const conAbierta = materializar(
    [{ started_at: `${fechaEnCurso}T08:00-03:00`, ended_at: null, last_heartbeat_at: `${fechaEnCurso}T10:29-03:00` }],
    conHorario([fechaEnCurso], horarioMat816),
    [fechaEnCurso],
    new Date(`${fechaEnCurso}T10:30-03:00`),
  );
  check(conAbierta[0]?.estado !== "salida_anticipada" && conAbierta[0]?.estado !== "incompleto", "F3: sesión abierta nunca es salida anticipada ni incompleto");
}

// ---------- Revisión paralela B: stale también en estado vivo y A1 ----------
{
  const fechaAlerta = "2026-12-08";
  const ahora = new Date(`${fechaAlerta}T12:00-03:00`);
  const sesionVieja = {
    started_at: `${fechaAlerta}T07:00-03:00`,
    ended_at: null,
    last_heartbeat_at: `${fechaAlerta}T07:10-03:00`,
    last_visible_at: `${fechaAlerta}T07:10-03:00`,
  };
  check(estadoVivo({ sesion: sesionVieja, ahora, horarioHoy: horarioMat816 }) === "ausente", "B: abierta stale antes de la entrada no tapa el ausente");
  const { alertasDe: alertasFinal } = await import("../../src/lib/presencia/alertas");
  const alertas = alertasFinal([{
    perfil_id: "p-stale",
    nombre: "Persona Stale",
    estado: "desconectado",
    horario: horarioMat816,
    sesion: sesionVieja,
    sesiones: [sesionVieja],
  }], ahora);
  check(alertas.some((a) => a.tipo === "A1"), "B: abierta stale no suprime la alerta A1");
}

// ---------- Revisión paralela C: el gate recomputa la foto parcial de ayer ----------
{
  const moduloMaterializar = await import("../../src/lib/presencia/materializar");
  const fechasGate = (moduloMaterializar as unknown as {
    fechasCerradasParaGate?: (desde: string, hoy: string, existentes: Set<string>) => string[];
  }).fechasCerradasParaGate;
  const hoyGate = "2026-12-08";
  const ayerGate = "2026-12-07";
  const resultado = fechasGate?.(ayerGate, hoyGate, new Set([ayerGate])) ?? [];
  check(resultado.length === 1 && resultado[0] === ayerGate, "C: la fila parcial de hoy se recomputa en el gate del día siguiente");
  const saltaViejas = fechasGate?.("2026-12-05", hoyGate, new Set(["2026-12-05", "2026-12-06", ayerGate])) ?? [];
  check(saltaViejas.length === 1 && saltaViejas[0] === ayerGate, "C: salta días cerrados anteriores pero nunca ayer");
}

// ---------- Final review F6: decisión pura de re-adquisición GPS ----------
{
  let gps: typeof import("../../src/lib/presencia/gps") | null = null;
  try {
    gps = await import("../../src/lib/presencia/gps");
  } catch {
    gps = null;
  }
  const decidir = gps?.correspondeSolicitarGps;
  const baseGps = { ahoraMs: 1_000_000, ultimaSolicitudMs: 690_000, visible: true, enHorario: true, enCurso: false };
  check(decidir?.(baseGps) === true, "F6: pasados 5 min, visible y en horario vuelve a pedir GPS");
  check(decidir?.({ ...baseGps, ahoraMs: 989_999 }) === false, "F6: antes de 5 min no vuelve a pedir GPS");
  check(decidir?.({ ...baseGps, visible: false }) === false, "F6: documento oculto nunca re-adquiere GPS");
  check(decidir?.({ ...baseGps, enHorario: false }) === true, "F6 (15/12): con GPS obligatorio 24/7 también refresca fuera de horario");
  check(decidir?.({ ...baseGps, enCurso: true }) === false, "F6: no solapa adquisiciones GPS");
  check(decidir?.({ ...baseGps, ultimaSolicitudMs: null }) === true, "F6: conserva la adquisición inicial al entrar");
}

// ---------- Arreglos finales: día en curso (en_curso) ----------
{
  const { estadoDelDiaEnCurso } = await import("../../src/lib/presencia/cumplimiento");
  const dia = "2026-12-04";
  const h816 = { ...horarioMat816, tolerancia_llegada_min: 5, tolerancia_salida_min: 5 };
  const en = (hhmm: string) => new Date(`${dia}T${hhmm}-03:00`);
  const base = {
    horario: h816 as HorarioDelDia,
    minutos_total: 0,
    minutos_esperados: 480,
    primera_vista: null as string | null,
    ultima_vista: null as string | null,
    sesion_viva: false,
  };
  const sinMin = (hhmm: string, extra: Record<string, unknown> = {}) => estadoDelDiaEnCurso({ ...base, ahora: en(hhmm), ...extra });

  check(NOMBRE_ESTADO_DIA.en_curso === "En curso", "en_curso tiene texto 'En curso'");
  check(sinMin("07:00") === "en_curso", "EC: antes de la entrada sin minutos es en_curso");
  check(sinMin("08:14") === "en_curso", "EC: 14 min después de la entrada todavía no es ausente");
  check(sinMin("08:15") === "ausente", "EC: ausente recién a entrada + 15 min");
  const h830 = { ...h816, tolerancia_llegada_min: 30 };
  check(sinMin("08:20", { horario: h830 }) === "en_curso", "EC: con tolerancia 30 no es ausente a los 20 min");
  check(sinMin("08:30", { horario: h830 }) === "ausente", "EC: ausente a entrada + max(15, tolerancia)");
  check(sinMin("12:00", { feriado: true }) === "feriado" && sinMin("12:00", { horario: { tipo: "libre" } as HorarioDelDia }) === "libre" && sinMin("12:00", { horario: null }) === "sin_horario", "EC: feriado/libre/sin_horario como siempre");
  const conMin = { minutos_total: 240, primera_vista: `${dia}T08:00-03:00`, ultima_vista: `${dia}T12:00-03:00` };
  check(sinMin("12:00", { ...conMin, sesion_viva: true }) === "en_curso", "EC: con minutos y sesión viva antes de la salida es en_curso");
  check(sinMin("12:00", { ...conMin, sesion_viva: false }) === "en_curso", "EC: con minutos, sin sesión viva pero antes de la salida es en_curso");
  check(sinMin("12:00", { ...conMin, primera_vista: `${dia}T08:10-03:00` }) === "llegada_tarde", "EC: llegó tarde → llegada_tarde");
  check(sinMin("16:30", { minutos_total: 480, primera_vista: `${dia}T08:00-03:00`, ultima_vista: `${dia}T16:30-03:00`, sesion_viva: true }) === "a_tiempo", "EC: sesión viva después de la salida y minutos cumplidos → a_tiempo");
  check(sinMin("16:30", { minutos_total: 400, primera_vista: `${dia}T08:00-03:00`, ultima_vista: `${dia}T16:30-03:00`, sesion_viva: true }) === "en_curso", "EC: sesión viva después de la salida sin cumplir minutos → en_curso");
  check(sinMin("16:30", { minutos_total: 400, primera_vista: `${dia}T08:00-03:00`, ultima_vista: `${dia}T15:00-03:00` }) === "salida_anticipada", "EC: terminado el día y sin sesión viva → estadoDelDia normal");
  check(sinMin("16:30", { minutos_total: 470, primera_vista: `${dia}T08:00-03:00`, ultima_vista: `${dia}T16:00-03:00` }) === "incompleto", "EC: terminado el día → incompleto normal");
  check(sinMin("18:00") === "ausente", "EC: terminado el día sin minutos → ausente");
}

// materializar: hoy en curso no tiene cumplimiento y no entra en los agregados
{
  const dia = "2026-12-08";
  const horario = { ...horarioMat816, tolerancia_llegada_min: 5, tolerancia_salida_min: 5 };
  const enCurso = materializar(
    [{ started_at: `${dia}T08:00-03:00`, ended_at: null, last_heartbeat_at: `${dia}T11:59:30-03:00`, perfil_id: "pEC" }],
    conHorario([dia], horario),
    [dia],
    new Date(`${dia}T12:00-03:00`),
  );
  check(enCurso[0]?.estado === "en_curso", "EC materializar: hoy con sesión viva antes de la salida es en_curso");
  check(enCurso[0]?.cumplimiento_pct === null, "EC materializar: cumplimiento null mientras el día no terminó");
  const cerrado = materializar(
    [{ started_at: `${dia}T08:00-03:00`, ended_at: `${dia}T16:00-03:00`, perfil_id: "pEC" }],
    conHorario([dia], horario),
    [dia],
    new Date(`${dia}T18:00-03:00`),
  );
  check(cerrado[0]?.estado === "a_tiempo" && cerrado[0]?.cumplimiento_pct === 100, "EC materializar: día terminado se calcula normal");
  const ayer = "2026-12-07";
  const pasado = materializar(
    [{ started_at: `${ayer}T08:00-03:00`, ended_at: `${ayer}T12:00-03:00`, perfil_id: "pEC" }],
    conHorario([ayer], horario),
    [ayer],
    new Date(`${dia}T12:00-03:00`),
  );
  check(pasado[0]?.estado === "salida_anticipada" && pasado[0]?.cumplimiento_pct === 50, "EC materializar: un día pasado nunca es en_curso");

  const { agregarReportePorPerfil, esDiaEnCurso } = await import("../../src/lib/presencia/materializar");
  const filaCerrada = { ...cerrado[0], perfil_id: "pEC", fecha: "2026-12-07" };
  const filas = [filaCerrada, { ...enCurso[0], perfil_id: "pEC" }];
  check(esDiaEnCurso(enCurso[0]) && !esDiaEnCurso(filaCerrada), "EC: esDiaEnCurso distingue las filas");
  const ag = agregarReportePorPerfil(filas, [{ id: "pEC", nombre: "E", usuario: "e" }])[0];
  check(ag.minutos_total === 480 && ag.minutos_esperados === 480 && ag.cumplimiento_pct === 100, "EC: el día en curso no entra en minutos reales ni esperados ni en el %");
  check(ag.promedio_diario_min === 480 && ag.dias_trabajados === 1, "EC: el día en curso no entra en el promedio");

  const { resumirPeriodo } = await import("../../src/lib/presencia/resumen-periodo");
  const rp = resumirPeriodo(filas);
  check(rp.minutos_total === 480 && rp.minutos_esperados === 480 && rp.cumplimiento_pct === 100 && rp.promedio_diario_min === 480, "EC: resumirPeriodo ignora el día en curso");
}

// ---------- Arreglos finales: sesión de ayer sin latidos (A1 + ausente) ----------
{
  const { alertasDe } = await import("../../src/lib/presencia/alertas");
  const { tiempoConectadoHoyMs } = await import("../../src/lib/presencia/cortes");
  const hoyZ = "2026-12-08";
  const ahoraZ = new Date(`${hoyZ}T14:20-03:00`);
  const h1422 = { ...horarioMat816, entrada: "14:00", salida: "22:00", tolerancia_llegada_min: 0, tolerancia_salida_min: 0 };
  const stale = { started_at: "2026-12-07T15:00:00-03:00", ended_at: null, last_heartbeat_at: "2026-12-07T21:00:00-03:00" };
  check(estadoVivo({ sesion: stale, ahora: ahoraZ, horarioHoy: h1422 }) === "ausente", "stale: sesión de ayer sin latidos con horario 14–22 a las 14:20 es ausente");
  const al = alertasDe(
    [{ perfil_id: "pS", nombre: "S", estado: "ausente", horario: h1422, sesion: stale, sesiones: [stale] }],
    ahoraZ,
  );
  check(al.some((a) => a.tipo === "A1"), "stale: dispara A1 'No se conectó'");
  const viva = { started_at: `${hoyZ}T14:05:00-03:00`, ended_at: null, last_heartbeat_at: `${hoyZ}T14:19:40-03:00` };
  check(alertasDe([{ perfil_id: "pS", nombre: "S", estado: "conectado", horario: h1422, sesion: viva, sesiones: [viva] }], ahoraZ).every((a) => a.tipo !== "A1"), "stale: una sesión viva de hoy no dispara A1");
  const tc = tiempoConectadoHoyMs([stale, viva], hoyZ, ahoraZ);
  check(Math.abs(tc - 15 * 60_000) < 1_000, "stale: el tiempo conectado de hoy no suma la sesión abierta sin latidos (" + tc + ")");
}

// ---------- Arreglos finales: qué días hay que (re)calcular ----------
{
  const { fechasPorCalcular, esDiaDefinitivo, primerDiaConActividad } = await import("../../src/lib/presencia/pendientes");
  check(esDiaDefinitivo("2026-12-05", "2026-12-06T10:00:00-03:00"), "pend: calculado al día siguiente es definitivo");
  check(!esDiaDefinitivo("2026-12-05", "2026-12-05T12:00:00-03:00"), "pend: calculado el mismo día no es definitivo");
  check(!esDiaDefinitivo("2026-12-05", "2026-12-05T23:30:00-03:00"), "pend: 23:30 AR del mismo día no es definitivo");
  check(esDiaDefinitivo("2026-12-05", "2026-12-06T02:30:00Z") === false, "pend: 02:30Z es todavía el día 5 en Argentina");
  check(esDiaDefinitivo("2026-12-05", "2026-12-06T03:00:00Z") === true, "pend: 03:00Z ya es el día 6 en Argentina");
  check(!esDiaDefinitivo("2026-12-05", null), "pend: sin calculado_en no es definitivo");
  const g = (fecha: string, calculado_en: string | null) => ({ fecha, calculado_en });
  const pend = fechasPorCalcular({
    hoy: "2026-12-08",
    primerDia: "2026-12-03",
    guardados: [g("2026-12-03", "2026-12-04T09:00:00-03:00"), g("2026-12-05", "2026-12-05T12:00:00-03:00"), g("2026-12-06", "2026-12-07T01:00:00-03:00")],
  });
  igual(pend, ["2026-12-04", "2026-12-05", "2026-12-07"], "pend: faltantes y no definitivos, aunque haya posteriores guardados");
  igual(fechasPorCalcular({ hoy: "2026-12-08", primerDia: null, guardados: [] }), [], "pend: sin actividad no se inventa nada");
  const lejosSinTope = fechasPorCalcular({ hoy: "2026-12-08", primerDia: "2026-01-01", guardados: [] });
  check(lejosSinTope.length === 341 && lejosSinTope[0] === "2026-01-01" && lejosSinTope[lejosSinTope.length - 1] === "2026-12-07", "pend (15/12): con retención permanente no recorta a 90 días (" + lejosSinTope.length + ")");
  const lejosConTope = fechasPorCalcular({ hoy: "2026-12-08", primerDia: "2026-01-01", guardados: [], retencionDias: 90 });
  check(lejosConTope.length === 90 && lejosConTope[0] === "2026-09-09" && lejosConTope[lejosConTope.length - 1] === "2026-12-07", "pend: con retencionDias explícito respeta el tope (" + lejosConTope[0] + ")");
  igual(fechasPorCalcular({ hoy: "2026-12-08", primerDia: "2026-12-08", guardados: [] }), [], "pend: hoy nunca es un día cerrado");
  check(primerDiaConActividad({ hoy: "2026-12-08", sesiones: [{ started_at: "2026-12-05T10:00:00-03:00" }, { started_at: "2026-12-06T10:00:00-03:00" }], asignaciones: [{ valid_from: "2026-12-04" }] }) === "2026-12-04", "pend: primer día = el más viejo entre sesión y asignación");
  check(primerDiaConActividad({ hoy: "2026-12-08", sesiones: [], asignaciones: [] }) === null, "pend: sin sesiones ni asignaciones → null");
}

// ---------- Arreglos finales: lectura paginada (tope de 1000 filas de PostgREST) ----------
{
  const { leerTodasLasFilas } = await import("../../src/lib/presencia/paginar");
  const total = 2500;
  const base = Array.from({ length: total }, (_, i) => ({ id: i + 1 }));
  const pedidos: number[][] = [];
  const servidor = (tope: number) => async (desde: number, hasta: number) => {
    pedidos.push([desde, hasta]);
    return { data: base.slice(desde, Math.min(hasta + 1, desde + tope)), error: null };
  };
  const todas = await leerTodasLasFilas<{ id: number }>(servidor(1000), "x_error");
  check(todas.length === total && todas[0].id === 1 && todas[total - 1].id === total, "pag: lee las 2500 filas completas, sin repetir ni perder");
  check(pedidos.length === 4, "pag: 3 páginas con datos y una vacía que cierra (" + pedidos.length + ")");
  const conTopeMenor = await leerTodasLasFilas<{ id: number }>(servidor(400), "x_error");
  check(conTopeMenor.length === total && new Set(conTopeMenor.map((f) => f.id)).size === total, "pag: si el servidor corta antes de lo pedido, sigue desde donde quedó");
  check((await leerTodasLasFilas(async () => ({ data: [], error: null }), "x_error")).length === 0, "pag: sin filas devuelve vacío");
  let codigoError = "";
  try {
    await leerTodasLasFilas(async () => ({ data: null, error: { message: "boom" } }), "presencia_sesiones_error");
  } catch (e) {
    codigoError = (e as { code?: string }).code ?? "";
  }
  check(codigoError === "presencia_sesiones_error", "pag: un error de la base corta con su código, sin datos parciales");
  let incompleto = "";
  try {
    await leerTodasLasFilas(servidor(1000), "presencia_sesiones_error", { maximoPaginas: 2 });
  } catch (e) {
    incompleto = (e as { code?: string }).code ?? "";
  }
  check(incompleto === "presencia_sesiones_error_incompleto", "pag: si se agota el límite de páginas falla en vez de devolver una lectura incompleta");
}

// ---------- Asignación con fecha retroactiva: no inventa ausencias previas a su alta ----------
{
  const { primerDiaConActividad } = await import("../../src/lib/presencia/pendientes");
  const retro = { valid_from: "2026-11-01", creado_en: "2026-12-05T10:00:00-03:00" };
  check(primerDiaConActividad({ hoy: "2026-12-08", sesiones: [], asignaciones: [retro] }) === "2026-12-05", "retro: sin sesiones, arranca el día en que se cargó la asignación");
  check(primerDiaConActividad({ hoy: "2026-12-08", sesiones: [{ started_at: "2026-12-04T10:00:00-03:00" }], asignaciones: [retro] }) === "2026-12-04", "retro: con sesiones previas, arranca en la primera sesión");
  check(primerDiaConActividad({ hoy: "2026-12-08", sesiones: [], asignaciones: [{ valid_from: "2026-12-07", creado_en: "2026-12-05T10:00:00-03:00" }] }) === "2026-12-07", "retro: asignación a futuro respecto de su alta, arranca en valid_from");
}

// ---------- Formato visible y export ----------
{
  const { celdaCsv, fechaVisible, instanteVisible } = await import("../../src/lib/presencia/formato");
  check(instanteVisible("2026-12-08T18:08:59.911+00:00").replace(/[^0-9:]+/g, " ") === "08 12 2026 15:08", "formato: instante en hora de Argentina, 24 h");
  check(fechaVisible("2026-12-08") === "08/12/2026", "formato: fecha dd/mm/aaaa");
  check(celdaCsv('a;"b"') === '"a;""b"""', "csv: escapa separador y comillas");
  check(celdaCsv("=1+1") === "'=1+1" && celdaCsv("@x") === "'@x", "csv: un texto no se ejecuta como fórmula");
  check(celdaCsv(-5) === "-5" && celdaCsv(null) === "", "csv: números y vacíos tal cual");
}

// ---------- Presentación: duraciones, fechas cortas, iniciales, conteos, orden y horarios ----------
{
  const { duracionMinutos, fechaCorta } = await import("../../src/lib/presencia/formato");
  const v = await import("../../src/lib/presencia/vista");
  check(duracionMinutos(370) === "6 h 10 min", "duración: 370 min → 6 h 10 min");
  check(duracionMinutos(360) === "6 h" && duracionMinutos(45) === "45 min" && duracionMinutos(0) === "0 min", "duración: horas justas, minutos y cero");
  check(duracionMinutos(369.6) === "6 h 10 min", "duración: nunca muestra decimales");
  check(duracionMinutos(null) === "—" && duracionMinutos(Number.NaN) === "—" && duracionMinutos(-5) === "0 min", "duración: vacío y negativos");
  check(fechaCorta("2026-12-08") === "mar 08/12", "fecha corta: martes 08/12");
  check(fechaCorta("2026-12-06") === "dom 06/12" && fechaCorta("2026-12-07") === "lun 07/12", "fecha corta: domingo y lunes");
  check(fechaCorta("basura") === "basura", "fecha corta: un texto raro queda igual");
  const { horaVisible } = await import("../../src/lib/presencia/formato");
  check(horaVisible("2026-12-08T11:58:30.000Z") === "08:58" && horaVisible(null) === "—" && horaVisible("x") === "—", "hora visible: en hora de Argentina, 24 h");

  check(v.iniciales("María Paula Gómez") === "MG" && v.iniciales("ana") === "A" && v.iniciales("  ") === "?" && v.iniciales(null) === "?", "iniciales");

  const filas = [
    { perfil_id: "a", estado: "conectado" as const },
    { perfil_id: "b", estado: "fuera_horario" as const },
    { perfil_id: "c", estado: "ausente" as const },
    { perfil_id: "d", estado: "conectado" as const },
    { perfil_id: "e", estado: "desconectado" as const },
  ];
  igual(v.contarVivos(filas, new Set(["c", "e", "zzz"])), { conectados: 2, ausentes: 1, conAlerta: 2 }, "conteos: ignora alertas de quien no está en la lista");
  igual(v.conAlertaPrimero(filas, new Set(["d", "b"])).map((f) => f.perfil_id), ["b", "d", "a", "c", "e"], "orden: con alerta primero y el resto como estaba");
  check(v.conAlertaPrimero(filas, new Set()).map((f) => f.perfil_id).join("") === "abcde", "orden: sin alertas no cambia nada");

  check(v.tonoEstadoVivo("conectado") === "ok" && v.tonoEstadoVivo("ausente") === "error", "tono vivo: conectado ok, ausente error");
  check(v.tonoEstadoVivo("fuera_horario") === "suave" && v.tonoEstadoVivo("sin_horario") === "suave" && v.tonoEstadoVivo("desconectado") === "neutro", "tono vivo: fuera de horario y sin horario suaves");
  check(v.tonoEstadoDia("a_tiempo") === "ok" && v.tonoEstadoDia("ausente") === "error" && v.tonoEstadoDia("llegada_tarde") === "atencion" && v.tonoEstadoDia("libre") === "suave", "tono día");

  check(v.progresoPct(240, 480) === 50 && v.progresoPct(600, 480) === 100 && v.progresoPct(-1, 480) === 0, "progreso: mitad, tope 100 y piso 0");
  check(v.progresoPct(100, 0) === null && v.progresoPct(100, Number.NaN) === null, "progreso: sin minutos esperados no hay barra");

  const dias = [
    { dia: 1, activo: true, entrada: "08:00", salida: "12:00" },
    { dia: 2, activo: false, entrada: "09:00", salida: "18:00" },
    { dia: 3, activo: true, entrada: "10:00", salida: "14:00" },
  ];
  igual(v.diasAGuardar(dias, true, { entrada: "09:00", salida: "17:00" }), [{ dia: 1, entrada: "09:00", salida: "17:00" }, { dia: 3, entrada: "09:00", salida: "17:00" }], "horario: mismo horario aplica el común solo a los días elegidos");
  igual(v.diasAGuardar(dias, false, { entrada: "09:00", salida: "17:00" }), [{ dia: 1, entrada: "08:00", salida: "12:00" }, { dia: 3, entrada: "10:00", salida: "14:00" }], "horario: apagado, cada día guarda lo suyo");
  check(v.diasAGuardar([], true, { entrada: "09:00", salida: "17:00" }).length === 0, "horario: sin días elegidos no guarda nada");
  check(v.tienenMismoHorario([]) && v.tienenMismoHorario([{ entrada: "09:00", salida: "18:00" }, { entrada: "09:00", salida: "18:00" }]), "mismo horario: vacío o iguales");
  check(!v.tienenMismoHorario([{ entrada: "09:00", salida: "18:00" }, { entrada: "09:00", salida: "17:00" }]), "mismo horario: distintos");
}

// ---------- Activación por persona: Presencia solo con horario asignado ----------
{
  const { presenciaActiva } = await import("../../src/lib/presencia/activacion");
  const hoy = "2026-12-09";
  check(presenciaActiva([], hoy) === false, "activación: sin asignaciones, Presencia apagada");
  check(presenciaActiva([{ valid_from: "2026-12-01", valid_to: null }], hoy) === true, "activación: asignación vigente sin fin la prende");
  check(presenciaActiva([{ valid_from: "2026-12-15", valid_to: null }], hoy) === true, "activación: asignación que empieza más adelante ya la prende (ve el aviso antes)");
  check(presenciaActiva([{ valid_from: "2026-11-01", valid_to: "2026-12-09" }], hoy) === false, "activación: asignación terminada (valid_to exclusivo = hoy) la apaga");
  check(presenciaActiva([{ valid_from: "2026-11-01", valid_to: "2026-12-10" }], hoy) === true, "activación: asignación que termina mañana sigue vigente hoy");
  check(presenciaActiva([{ valid_from: "2026-11-01", valid_to: "2026-11-30" }, { valid_from: "2026-12-20", valid_to: null }], hoy) === true, "activación: alcanza con una vigente o futura");
  check(presenciaActiva([{ valid_from: "x", valid_to: null }], hoy) === false, "activación: fechas inválidas no la prenden");
}

// ---------- GPS obligatorio 24/7 (15/12): máquina de estados pura ----------
{
  const g = await import("../../src/lib/presencia/gps-obligatorio");

  check(g.coordenadasGpsValidas(-38.0055, -57.5426) === true, "gps-ob: coordenadas válidas en rango");
  check(g.coordenadasGpsValidas(90, -180) === true && g.coordenadasGpsValidas(-90, 180) === true, "gps-ob: bordes exactos válidos");
  check(g.coordenadasGpsValidas(90.01, 0) === false && g.coordenadasGpsValidas(0, -180.01) === false, "gps-ob: fuera de rango rechazadas");
  check(g.coordenadasGpsValidas(NaN, -58) === false && g.coordenadasGpsValidas(null, -58) === false, "gps-ob: NaN o null rechazadas");

  check(g.motivoErrorGeolocalizacion(1) === "denegado", "gps-ob: código 1 → denegado");
  check(g.motivoErrorGeolocalizacion(2) === "no_disponible", "gps-ob: código 2 → no_disponible");
  check(g.motivoErrorGeolocalizacion(3) === "timeout", "gps-ob: código 3 → timeout");
  check(g.motivoErrorGeolocalizacion(99) === "no_disponible", "gps-ob: código desconocido → no_disponible");

  check(g.normalizarPermisoNavegador("granted") === "granted", "gps-ob: granted normalizado");
  check(g.normalizarPermisoNavegador("denied") === "denied", "gps-ob: denied normalizado");
  check(g.normalizarPermisoNavegador("prompt") === "prompt", "gps-ob: prompt normalizado");
  check(g.normalizarPermisoNavegador("raro") === "desconocido", "gps-ob: valor desconocido");

  check(g.requierePuertaGps({ activo: true, debeCambiarClave: false }) === true, "gps-ob: activo sin clave provisoria requiere GPS (incluye admins)");
  check(g.requierePuertaGps({ activo: true, debeCambiarClave: true }) === false, "gps-ob: con clave provisoria deja pasar a /cuenta");
  check(g.requierePuertaGps({ activo: false, debeCambiarClave: false }) === false, "gps-ob: usuario inactivo no pide GPS");

  check(g.estadoInicialPuertaGps({ soportaGeolocalizacion: false, permiso: "granted" }) === "no_disponible", "gps-ob: sin soporte → no_disponible");
  check(g.estadoInicialPuertaGps({ soportaGeolocalizacion: true, permiso: "denied" }) === "bloqueado", "gps-ob: permiso denegado → bloqueado de entrada");
  check(g.estadoInicialPuertaGps({ soportaGeolocalizacion: true, permiso: "granted" }) === "verificando", "gps-ob: permiso granted → verificando automático");
  check(g.estadoInicialPuertaGps({ soportaGeolocalizacion: true, permiso: "prompt" }) === "verificando", "gps-ob: permiso prompt → verificando automático");

  check(g.estadoTrasPosicionGps({ lat: -34.6, lng: -58.4 }) === "habilitado", "gps-ob: posición válida habilita el portal");
  check(g.estadoTrasPosicionGps({ lat: 95, lng: -58.4 }) === "no_disponible", "gps-ob: posición inválida bloquea");
  check(g.estadoTrasPosicionGps(null) === "no_disponible", "gps-ob: sin posición bloquea");

  check(g.estadoTrasErrorGps("denegado") === "bloqueado", "gps-ob: error denegado → bloqueado");
  check(g.estadoTrasErrorGps("timeout") === "timeout", "gps-ob: error timeout → timeout");
  check(g.estadoTrasErrorGps("no_disponible") === "no_disponible", "gps-ob: error no_disponible → no_disponible");
  check(g.estadoTrasErrorGps("sin_soporte") === "no_disponible", "gps-ob: error sin_soporte → no_disponible");

  check(g.estadoTrasCambioPermiso("denied", "habilitado") === "bloqueado", "gps-ob: revocar permiso en vivo bloquea de inmediato");
  check(g.estadoTrasCambioPermiso("prompt", "habilitado") === "requiere_permiso", "gps-ob: resetear permiso en vivo vuelve a exigir autorización");
  check(g.estadoTrasCambioPermiso("granted", "bloqueado") === "verificando", "gps-ob: rehabilitar desde candado dispara reverificación automática");
  check(g.estadoTrasCambioPermiso("granted", "habilitado") === "habilitado", "gps-ob: seguir granted mantiene habilitado");

  check(g.puedeAccederAlPortal("habilitado", true) === true, "gps-ob: habilitado puede usar el portal");
  for (const est of ["verificando", "requiere_permiso", "bloqueado", "no_disponible", "timeout"] as const) {
    check(g.puedeAccederAlPortal(est, true) === false, `gps-ob: estado ${est} bloquea el portal`);
  }
  check(g.puedeAccederAlPortal("bloqueado", false) === true, "gps-ob: cuando no requiere puerta, no bloquea");

  check(g.convieneReintentoPrecisionEstandar("timeout", true) === true, "gps-ob: timeout con alta precisión reintenta estándar");
  check(g.convieneReintentoPrecisionEstandar("no_disponible", true) === true, "gps-ob: no_disponible con alta precisión reintenta estándar");
  check(g.convieneReintentoPrecisionEstandar("denegado", true) === false, "gps-ob: denegado nunca reintenta");
  check(g.convieneReintentoPrecisionEstandar("timeout", false) === false, "gps-ob: ya en estándar no entra en bucle");
}

// ---------- Horario vigente y próximo en Usuarios ----------
{
  const { resolverHorarioUsuario } = await import("../../src/lib/presencia/horario-usuario");
  const hoy = "2026-12-17";

  const vacio = resolverHorarioUsuario([], hoy);
  check(vacio.vigente === null && vacio.proximo === null, "horario-usuario: sin asignaciones da null");

  const cerradaHoy = resolverHorarioUsuario(
    [{ horarioId: 1, horarioNombre: "Viejo", validFrom: "2026-12-01", validTo: "2026-12-17" }],
    hoy,
  );
  check(cerradaHoy.vigente === null && cerradaHoy.proximo === null, "horario-usuario: valid_to exclusivo igual a hoy ya no es vigente");

  const conProximo = resolverHorarioUsuario(
    [
      { horarioId: 1, horarioNombre: "Viejo", validFrom: "2026-11-01", validTo: "2026-12-01" },
      { horarioId: 2, horarioNombre: "Jornada Laboral", validFrom: "2026-12-01", validTo: "2027-01-01" },
      { horarioId: 3, horarioNombre: "Verano", validFrom: "2027-01-01", validTo: null },
      { horarioId: 4, horarioNombre: "Otoño", validFrom: "2027-03-01", validTo: null },
    ],
    hoy,
  );
  check(
    conProximo.vigente?.horarioId === 2 &&
      conProximo.vigente?.horarioNombre === "Jornada Laboral" &&
      conProximo.proximo?.horarioId === 3 &&
      conProximo.proximo?.validFrom === "2027-01-01",
    "horario-usuario: resuelve vigente actual y próximo más cercano",
  );
}

// ---------- Inasistencias: superposición al leer (Task 4) ----------
{
  const { superponerFilas, estadoDeCelda } = await import("../../src/lib/inasistencias/dias");
  const { NOMBRE_ESTADO_VISTA } = await import("../../src/lib/presencia/textos");
  const v = await import("../../src/lib/presencia/vista");
  const { agregarReportePorPerfil, filtrarReporte, esDiaEnCurso } = await import("../../src/lib/presencia/materializar");
  const { resumirPeriodo } = await import("../../src/lib/presencia/resumen-periodo");
  const { alertasDe } = await import("../../src/lib/presencia/alertas");
  const { filtrarFilas } = await import("../../src/components/presencia/filtros-vivos");

  const fila = (perfil_id: string, fecha: string, estado: string, min = 0, esp = 480, pct: number | null = 0) => ({
    perfil_id,
    fecha,
    minutos_total: min,
    minutos_activo: min,
    minutos_inactivo: 0,
    minutos_esperados: esp,
    primera_vista: null,
    ultima_vista: null,
    estado: estado as never,
    cumplimiento_pct: pct,
  });
  const av = (perfil_id: string, desde: string, hasta: string, estado: string) => ({ perfil_id, desde, hasta, estado: estado as never });

  // La superposición no toca las filas de origen (lo guardado sigue crudo).
  const crudas = [fila("a", "2026-12-07", "ausente"), fila("a", "2026-12-08", "llegada_tarde", 60, 480, 12), fila("b", "2026-12-07", "ausente")];
  const copia = JSON.stringify(crudas);
  const vistas = superponerFilas(crudas, [av("a", "2026-12-07", "2026-12-08", "avisada")]);
  check(JSON.stringify(crudas) === copia, "superponerFilas: no modifica las filas de origen");
  igual(vistas.map((f) => f.estado), ["aviso", "aviso", "ausente"], "superponerFilas: cubre también 'llegada tarde' y no toca a otra persona");
  igual(superponerFilas(crudas, []).map((f) => f.estado), ["ausente", "llegada_tarde", "ausente"], "superponerFilas: sin avisos todo se ve como hoy");
  check(vistas[1].minutos_total === 60, "superponerFilas: los minutos conectados se siguen viendo");

  // Calendario semanal: con aviso y horario que trabaja, aunque no haya fila.
  const av1 = [av("a", "2026-12-10", "2026-12-12", "justificada")];
  check(estadoDeCelda(null, true, "a", "2026-12-11", av1) === "justificada", "celda sin fila, día de trabajo, con aviso: lo muestra");
  check(estadoDeCelda(null, false, "a", "2026-12-11", av1) === null, "celda sin fila en día libre o sin horario: nada");
  check(estadoDeCelda(null, true, "a", "2026-12-14", av1) === null, "celda sin fila ni aviso: nada");
  check(estadoDeCelda("a_tiempo", true, "a", "2026-12-11", av1) === "justificada", "celda con fila: el aviso reemplaza el estado");
  check(estadoDeCelda("feriado", true, "a", "2026-12-11", av1) === "feriado", "celda feriado: manda el feriado");

  // Textos y tonos de los estados nuevos.
  check(NOMBRE_ESTADO_VISTA.aviso === "Avisó" && NOMBRE_ESTADO_VISTA.justificada === "Ausencia justificada" && NOMBRE_ESTADO_VISTA.no_justificada === "Ausencia no justificada", "textos de los estados con aviso");
  check(NOMBRE_ESTADO_VISTA.a_tiempo === NOMBRE_ESTADO_DIA.a_tiempo && Object.keys(NOMBRE_ESTADO_VISTA).length === Object.keys(NOMBRE_ESTADO_DIA).length + 4, "la vista suma los 4 estados sin perder ninguno");
  check(v.tonoEstadoDia("aviso") === "atencion" && v.tonoEstadoDia("justificada") === "suave" && v.tonoEstadoDia("no_justificada") === "error", "tonos de los estados con aviso");

  // Agregados: avisada y justificada salen del promedio y de las ausencias.
  const dias = [
    fila("p", "2026-12-01", "a_tiempo", 480, 480, 100),
    fila("p", "2026-12-02", "justificada", 0, 480, 0),
    fila("p", "2026-12-03", "aviso", 30, 480, 6),
    fila("p", "2026-12-04", "no_justificada", 0, 480, 0),
    fila("p", "2026-12-05", "ausente", 0, 480, 0),
    fila("p", "2026-12-08", "llegada_tarde", 240, 480, 50),
  ];
  const ag = agregarReportePorPerfil(dias, [{ id: "p", nombre: "P", usuario: "p" }])[0];
  check(ag.justificadas === 1 && ag.avisadas === 1, "agregado: justificadas y avisadas aparte");
  check(ag.ausentes === 2, "agregado: la no justificada cuenta como ausencia (y la ausente de siempre)");
  check(ag.minutos_esperados === 480 * 4 && ag.minutos_total === 720, "agregado: justificada y avisada no suman esperados ni reales; la no justificada sí");
  check(ag.cumplimiento_pct === 38 && ag.dias_trabajados === 2 && ag.promedio_diario_min === 360 && ag.tardanzas === 1, "agregado: promedio, días trabajados y tardanzas sin los días con aviso");
  const hoyAviso = [fila("p", "2026-12-09", "aviso", 10, 480, null), fila("p", "2026-12-10", "no_justificada", 0, 480, null)];
  check(esDiaEnCurso(hoyAviso[0]), "una fila en curso sigue siendo en curso aunque se superponga");
  const agHoy = agregarReportePorPerfil(hoyAviso, [{ id: "p", nombre: "P", usuario: "p" }])[0];
  check(agHoy.avisadas === 1 && agHoy.ausentes === 1 && agHoy.minutos_total === 0 && agHoy.minutos_esperados === 0 && agHoy.dias_trabajados === 0, "agregado: el aviso de hoy cuenta aunque el día esté en curso, sin entrar al promedio");

  const rp = resumirPeriodo(dias);
  check(rp.justificadas === 1 && rp.avisadas === 1 && rp.ausentes === 2 && rp.minutos_esperados === 480 * 4 && rp.cumplimiento_pct === 38, "resumen: mismas reglas que los agregados");
  check(rp.dias_trabajados === 2 && rp.promedio_diario_min === 360 && rp.tardanzas === 1, "resumen: días trabajados, promedio y tardanzas sin los días con aviso");

  // Filtros del reporte (se aplican después de superponer).
  const hoy = "2026-12-09";
  const ahoraFilas = [fila("a", hoy, "ausente"), fila("b", hoy, "aviso"), fila("c", hoy, "justificada"), fila("d", hoy, "no_justificada"), fila("e", hoy, "llegada_tarde")];
  igual(filtrarReporte(ahoraFilas, { rapido: "ausentes_hoy" }, { hoy }).map((f) => f.perfil_id), ["a", "d"], "ausentes hoy: sin avisadas ni justificadas, con no justificadas");
  igual(filtrarReporte(ahoraFilas, { rapido: "tarde_hoy" }, { hoy }).map((f) => f.perfil_id), ["e"], "tarde hoy: quien avisó ya no figura como tarde");

  // Lista en vivo.
  const horario = { tipo: "trabaja" as const, entrada: "09:00", salida: "17:00", tolerancia_llegada_min: 0, tolerancia_salida_min: 0, almuerzo: null, horario_id: 1 };
  const ses = { started_at: "2026-12-09T12:00:00Z", ended_at: null, last_heartbeat_at: "2026-12-09T12:30:00Z" };
  check(v.avisoQueReemplaza({ estado: "ausente", aviso_hoy: "aviso" }) === "aviso" && v.avisoQueReemplaza({ estado: "desconectado", aviso_hoy: "no_justificada" }) === "no_justificada", "en vivo: ausente o desconectada, el aviso reemplaza al estado");
  check(v.avisoQueReemplaza({ estado: "fuera_horario", sesion: null, aviso_hoy: "aviso" }) === "aviso", "en vivo: fuera de horario sin sesión (todavía no empezó), el aviso reemplaza");
  check(v.avisoQueReemplaza({ estado: "conectado", sesion: ses, aviso_hoy: "aviso" }) === null && v.avisoComoMarca({ estado: "conectado", sesion: ses, aviso_hoy: "aviso" }) === "aviso", "en vivo: conectada, su estado de siempre y el aviso como marca");
  check(v.avisoQueReemplaza({ estado: "fuera_horario", sesion: ses, aviso_hoy: "justificada" }) === null && v.avisoComoMarca({ estado: "fuera_horario", sesion: ses, aviso_hoy: "justificada" }) === "justificada", "en vivo: conectada fuera de horario, marca");
  check(v.avisoQueReemplaza({ estado: "ausente" }) === null && v.avisoComoMarca({ estado: "ausente" }) === null, "en vivo: sin aviso, todo igual que antes");
  const viva = (perfil_id: string, estado: string, aviso_hoy?: string) => ({ perfil_id, estado: estado as never, sesion: estado === "conectado" ? (ses as never) : null, aviso_hoy: (aviso_hoy ?? null) as never });
  const filasVivas = [viva("a", "ausente"), viva("b", "ausente", "aviso"), viva("c", "ausente", "justificada"), viva("d", "desconectado", "no_justificada"), viva("e", "conectado", "aviso"), viva("f", "ausente", "no_justificada")];
  igual(v.contarVivos(filasVivas, new Set()), { conectados: 1, ausentes: 3, conAlerta: 0 }, "conteos en vivo: ausentes sin avisadas ni justificadas, con las no justificadas");
  igual(filtrarFilas(filasVivas as never, "ausentes", new Set()).map((f) => f.perfil_id), ["a", "d", "f"], "filtro ausentes: excluye avisada y justificada");

  // Alertas A1/A2.
  const ahora = new Date("2026-12-09T13:00:00Z"); // 10:00 AR, con entrada 09:00
  const conAviso = (aviso_hoy: string | null) => [{ perfil_id: "x", nombre: "X", estado: "ausente" as const, horario, sesion: null, sesiones: [], aviso_hoy: aviso_hoy as never }];
  check(alertasDe(conAviso(null), ahora).some((a) => a.tipo === "A1"), "alertas: sin aviso, A1 como siempre");
  check(alertasDe(conAviso("aviso"), ahora).length === 0 && alertasDe(conAviso("justificada"), ahora).length === 0, "alertas: avisada o justificada no disparan A1");
  check(alertasDe(conAviso("no_justificada"), ahora).some((a) => a.tipo === "A1"), "alertas: no justificada sigue disparando A1");
  const sesionVieja = { started_at: "2026-12-09T12:00:00Z", ended_at: null, last_heartbeat_at: "2026-12-09T12:10:00Z" };
  const conSesion = (aviso_hoy: string | null) => [{ perfil_id: "x", nombre: "X", estado: "desconectado" as const, horario, sesion: sesionVieja, sesiones: [sesionVieja], aviso_hoy: aviso_hoy as never }];
  check(alertasDe(conSesion(null), ahora).some((a) => a.tipo === "A2"), "alertas: sin aviso, A2 como siempre");
  check(alertasDe(conSesion("aviso"), ahora).length === 0 && alertasDe(conSesion("justificada"), ahora).length === 0, "alertas: avisada o justificada no disparan A2");
  check(alertasDe(conSesion("no_justificada"), ahora).some((a) => a.tipo === "A2"), "alertas: no justificada sigue disparando A2");
}

// ---------- Inasistencias: retoques de la revisión ----------
{
  const { superponerFilas } = await import("../../src/lib/inasistencias/dias");
  const { agregarReportePorPerfil } = await import("../../src/lib/presencia/materializar");
  const { resumirPeriodo } = await import("../../src/lib/presencia/resumen-periodo");
  const f = (fecha: string, estado: string, min: number, pct: number | null) => ({ perfil_id: "q", fecha, minutos_total: min, minutos_activo: min, minutos_inactivo: 0, minutos_esperados: 480, primera_vista: null, ultima_vista: null, estado: estado as never, cumplimiento_pct: pct });
  const av = (estado: string) => [{ perfil_id: "q", desde: "2026-12-01", hasta: "2026-12-31", estado: estado as never }];
  const crudas = [f("2026-12-02", "ausente", 0, 0)];
  check(superponerFilas(crudas, av("avisada"))[0].cumplimiento_pct === null && superponerFilas(crudas, av("justificada"))[0].cumplimiento_pct === null, "aviso y justificada: sin porcentaje en la fila de vista");
  check(superponerFilas(crudas, av("no_justificada"))[0].cumplimiento_pct === 0 && superponerFilas(crudas, [])[0].cumplimiento_pct === 0, "no justificada y sin aviso: el porcentaje no cambia");
  check(crudas[0].cumplimiento_pct === 0, "lo de origen sigue con su porcentaje");
  const nj = [f("2026-12-02", "no_justificada", 60, 13), f("2026-12-03", "a_tiempo", 480, 100)];
  const ag = agregarReportePorPerfil(nj, [{ id: "q", nombre: "Q", usuario: "q" }])[0];
  check(ag.ausentes === 1 && ag.dias_trabajados === 1 && ag.minutos_total === 540, "agregado: no justificada con minutos es ausencia y no día trabajado");
  const rp = resumirPeriodo(nj);
  check(rp.ausentes === 1 && rp.dias_trabajados === 1 && rp.promedio_diario_min === 540, "resumen: no justificada con minutos es ausencia y no día trabajado");
}

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
