// Prueba del service worker real (public/sw.js): a qué pantalla lleva cada
// notificación push. Lo carga con node:vm y un `self` falso, sin navegador ni red.
import { readFileSync } from "node:fs";
import { register } from "node:module";
import vm from "node:vm";

register(new URL("../presencia/resolver.mjs", import.meta.url));

const { armarContenidoPushHoraExtra, armarContenidoPushInasistencia, armarContenidoPushTarea } = await import(
  "../../src/lib/push/validar"
);
const { DESTINO_PUSH_AREA, DESTINO_PUSH_MEDICO } = await import("../../src/lib/coberturas/formularios/avisos");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

type Aviso = { titulo: string; url: string };
type Manejador = (event: unknown) => void;

const manejadores: Record<string, Manejador> = {};
let avisos: Aviso[] = [];
const self = {
  location: { origin: "https://portal.ejemplo" },
  addEventListener: (tipo: string, manejador: Manejador) => {
    manejadores[tipo] = manejador;
  },
  registration: {
    showNotification: (titulo: string, opciones: { data: { url: string } }) => {
      avisos.push({ titulo, url: opciones.data.url });
      return Promise.resolve();
    },
  },
};
vm.runInNewContext(readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8"), { self });

// Dispara `push` y devuelve el destino que recibió showNotification.
function destino(leerDatos: () => unknown): string {
  avisos = [];
  manejadores.push({ data: { json: leerDatos }, waitUntil: () => {} });
  return avisos.length === 1 ? avisos[0].url : `(${avisos.length} avisos)`;
}

function llevaA(url: unknown, esperado: string) {
  const recibido = destino(() => ({ title: "Aviso", body: "Prueba", tag: "prueba", url }));
  check(recibido === esperado, `${String(url)} lleva a ${esperado} (llevó a ${recibido})`);
}

// --- Inasistencias ---
for (const url of [
  "/admin/inasistencias",
  "/admin/inasistencias/42",
  "/mi-jornada/inasistencias",
  "/mi-jornada/inasistencias/42",
]) {
  llevaA(url, url);
}

// --- destinos que ya funcionaban ---
for (const url of [
  "/tareas",
  "/tareas/42",
  "/coberturas/vencimientos",
  "/autorizaciones",
  "/mi-jornada/horas-extra",
  "/mi-jornada/horas-extra/42",
  "/admin/horas-extra",
  "/admin/horas-extra/42",
]) {
  llevaA(url, url);
}

// --- parecidos pero inválidos: van a /tareas ---
for (const url of [
  "/admin/inasistenciasX",
  "/admin/inasistencias-otra/42",
  "/mi-jornada/inasistenciasX",
  "/mi-jornada/inasistencias-otra/42",
  "/inasistencias/archivos/42",
  "//otro.ejemplo/admin/inasistencias/42",
  "https://otro.ejemplo/admin/inasistencias/42",
  undefined,
]) {
  llevaA(url, "/tareas");
}
check(
  destino(() => {
    throw new SyntaxError("JSON roto");
  }) === "/tareas",
  "un contenido ilegible lleva a /tareas",
);

// --- lo que arma el servidor llega entero: si se suma un aviso nuevo, sw.js tiene que conocer su destino ---
for (const paraAdmin of [true, false]) {
  for (const id of [42, -1]) {
    const inasistencia = armarContenidoPushInasistencia({ id, paraAdmin });
    check(destino(() => inasistencia) === inasistencia.url, `el aviso de inasistencia abre ${inasistencia.url}`);
    const horaExtra = armarContenidoPushHoraExtra({ id, tipo: "nueva", detalle: "Prueba", paraAdmin });
    check(destino(() => horaExtra) === horaExtra.url, `el aviso de horas extra abre ${horaExtra.url}`);
  }
}
const tarea = armarContenidoPushTarea({ id: 42, titulo: "Prueba" });
check(destino(() => tarea) === tarea.url, `el aviso de tarea abre ${tarea.url}`);
for (const url of [DESTINO_PUSH_AREA, DESTINO_PUSH_MEDICO]) llevaA(url, url);

// --- Vacaciones ---
for (const url of ["/admin/vacaciones", "/mi-jornada/vacaciones"]) llevaA(url, url);
for (const url of [
  "/admin/vacacionesX",
  "/admin/vacaciones-otra",
  "/mi-jornada/vacacionesX",
  "/admin/vacaciones/personas",
  "https://otro.ejemplo/admin/vacaciones",
]) {
  llevaA(url, "/tareas");
}
{
  const { armarContenidoPushVacaciones } = await import("../../src/lib/push/validar");
  for (const paraAdmin of [true, false]) {
    const vacaciones = armarContenidoPushVacaciones({ id: 42, paraAdmin });
    check(destino(() => vacaciones) === vacaciones.url, `el aviso de vacaciones abre ${vacaciones.url}`);
  }
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
