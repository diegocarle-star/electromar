// Orden de "Mis tareas", situación de cada tarea y registro por persona.
// Funciones puras, probadas en pruebas/tareas. Sin "server-only".
import {
  completadaTarde,
  estaAbierta,
  estaBloqueadaPorPlazo,
  estaHabilitada,
  estaPorVencer,
  estaVencida,
  faltaPara,
  retraso,
  type TiemposTarea,
} from "./tiempo";

// Cómo se ve una tarea ahora. Todo se calcula (nada de esto se guarda):
// - bloqueada_plazo: venció y nadie la habilitó (el asignado no puede hacer nada);
// - por_vencer: le quedan 24 h o menos (de la fecha original o de la nueva);
// - habilitada: venció, pero tiene una nueva fecha límite vigente;
// - en_espera: el empleado la puso en espera (en la base, estado "bloqueada").
export type Situacion =
  | "bloqueada_plazo"
  | "por_vencer"
  | "habilitada"
  | "en_espera"
  | "pendiente"
  | "completada_tarde"
  | "completada"
  | "anulada";

export function situacion(t: TiemposTarea, ahora: Date): Situacion {
  // Una en espera también vence y también avisa que está por vencer (el
  // reloj sigue corriendo); la etiqueta "En espera" se suma aparte.
  if (estaBloqueadaPorPlazo(t, ahora)) return "bloqueada_plazo";
  if (estaPorVencer(t, ahora)) return "por_vencer";
  if (estaHabilitada(t, ahora)) return "habilitada";
  if (t.estado === "bloqueada") return "en_espera";
  if (t.estado === "pendiente") return "pendiente";
  if (t.estado === "completada") return completadaTarde(t) ? "completada_tarde" : "completada";
  return "anulada";
}

// Abiertas primero, por fecha límite (la más vieja arriba: así las vencidas
// quedan primero solas); debajo, completadas y anuladas, la más nueva arriba.
export function ordenarMisTareas<T extends TiemposTarea & { id: number; actualizadoEn: string }>(tareas: T[]): T[] {
  const abiertas = tareas.filter(estaAbierta).sort((a, b) => a.venceEn.localeCompare(b.venceEn) || a.id - b.id);
  const cerradas = tareas
    .filter((t) => !estaAbierta(t))
    .sort((a, b) => (b.completadaEn ?? b.actualizadoEn).localeCompare(a.completadaEn ?? a.actualizadoEn) || b.id - a.id);
  return [...abiertas, ...cerradas];
}

export type ItemRegistro = { id: number; titulo: string; milis: number };

export type RegistroPersona = {
  asignadas: number; // sin las anuladas
  aTiempo: number;
  tarde: ItemRegistro[]; // con el retraso de cada una
  vencidas: ItemRegistro[]; // abiertas y vencidas (habilitadas o no), con cuánto llevan desde la fecha original
  enEspera: number; // las que el empleado puso en espera (estado "bloqueada" en la base)
  anuladas: number;
  habilitaciones: number; // cuántas veces tuvieron que habilitarle una tarea vencida
};

export const registroVacio = (): RegistroPersona => ({
  asignadas: 0,
  aTiempo: 0,
  tarde: [],
  vencidas: [],
  enEspera: 0,
  anuladas: 0,
  habilitaciones: 0,
});

// Números de cada persona. Las anuladas no entran en los demás números (salvo
// las habilitaciones, que ya pasaron). `habilitacionesPorTarea`: id de tarea →
// cuántos eventos "habilitada" tiene.
export function registroPorPersona<T extends TiemposTarea & { id: number; titulo: string; asignadoId: string }>(
  tareas: T[],
  ahora: Date,
  habilitacionesPorTarea: Map<number, number> = new Map(),
): Map<string, RegistroPersona> {
  const porPersona = new Map<string, RegistroPersona>();
  for (const t of tareas) {
    const r = porPersona.get(t.asignadoId) ?? registroVacio();
    porPersona.set(t.asignadoId, r);
    r.habilitaciones += habilitacionesPorTarea.get(t.id) ?? 0;
    if (t.estado === "anulada") {
      r.anuladas++;
      continue;
    }
    r.asignadas++;
    if (t.estado === "completada") {
      const atraso = retraso(t) ?? 0;
      if (atraso > 0) r.tarde.push({ id: t.id, titulo: t.titulo, milis: atraso });
      else r.aTiempo++;
      continue;
    }
    if (t.estado === "bloqueada") r.enEspera++;
    if (estaVencida(t, ahora)) r.vencidas.push({ id: t.id, titulo: t.titulo, milis: -faltaPara(t, ahora) });
  }
  for (const r of porPersona.values()) {
    r.tarde.sort((a, b) => b.milis - a.milis);
    r.vencidas.sort((a, b) => b.milis - a.milis);
  }
  return porPersona;
}

// Los números del panel personal, arriba de "Mis tareas". Son los de una sola
// persona y desde siempre. Las anuladas no cuentan.
// - pendientes: las que esperan y todavía están a tiempo (sin en espera ni vencidas);
//   porVencer son las de ese grupo que vencen en 24 h o menos.
// - enEspera: las que la persona puso en espera, aunque ya estén vencidas.
// - vencidas: las abiertas con la fecha original pasada, en espera o no, habilitadas o no.
//   Por eso una en espera vencida cuenta en dos lugares, igual que en el registro del admin.
//   bloqueadasPorPlazo son las de ese grupo que nadie habilitó (no se pueden completar).
export type ResumenPersonal = {
  hechas: { total: number; aTiempo: number; tarde: number };
  enEspera: number;
  pendientes: number;
  porVencer: number;
  vencidas: number;
  bloqueadasPorPlazo: number;
};

export function resumenPersonal(tareas: TiemposTarea[], ahora: Date): ResumenPersonal {
  const r: ResumenPersonal = {
    hechas: { total: 0, aTiempo: 0, tarde: 0 },
    enEspera: 0,
    pendientes: 0,
    porVencer: 0,
    vencidas: 0,
    bloqueadasPorPlazo: 0,
  };
  for (const t of tareas) {
    if (t.estado === "completada") {
      r.hechas.total++;
      if (completadaTarde(t)) r.hechas.tarde++;
      else r.hechas.aTiempo++;
      continue;
    }
    if (!estaAbierta(t)) continue;
    const vencida = estaVencida(t, ahora);
    if (vencida) r.vencidas++;
    if (estaBloqueadaPorPlazo(t, ahora)) r.bloqueadasPorPlazo++;
    if (t.estado === "bloqueada") r.enEspera++;
    else if (!vencida) {
      r.pendientes++;
      if (estaPorVencer(t, ahora)) r.porVencer++;
    }
  }
  return r;
}
