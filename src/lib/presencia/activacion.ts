// Presencia se activa por persona: recién cuando tiene un horario asignado
// (vigente hoy o que empieza más adelante). Sin horario no se registra nada,
// no ve el aviso de privacidad ni "Mi jornada". Función pura.

import { esFechaISO } from "./fechas";

export type AsignacionActivacion = { valid_from: string; valid_to: string | null };

// `valid_to` es EXCLUSIVO: una asignación con `valid_to = hoy` ya terminó.
export function presenciaActiva(asignaciones: AsignacionActivacion[], hoy: string): boolean {
  if (!esFechaISO(hoy)) return false;
  return (asignaciones ?? []).some(
    (a) => !!a && esFechaISO(a.valid_from) && (a.valid_to == null || (esFechaISO(a.valid_to) && a.valid_to > hoy)),
  );
}
