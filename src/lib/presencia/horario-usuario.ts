// Resuelve el horario vigente hoy y el próximo cambio programado de una
// persona a partir de sus asignaciones. Sin "server-only" para probarlo
// directo en Node (pruebas/presencia).

export type AsignacionBasica = {
  horarioId: number;
  horarioNombre: string;
  validFrom: string; // YYYY-MM-DD inclusive
  validTo: string | null; // YYYY-MM-DD exclusivo; null = sin fin
};

export type ResumenHorarioUsuario = {
  horarioId: number;
  horarioNombre: string;
  validFrom: string;
};

// `valid_to` en la base es exclusivo (`[valid_from, valid_to)`).
// Si varias asignaciones pasadas/futuras existieran por datos históricos,
// la vigente es la de mayor `validFrom` que incluye `hoy`, y la próxima es la
// de menor `validFrom` estrictamente posterior a `hoy`.
export function resolverHorarioUsuario(
  asignaciones: readonly AsignacionBasica[],
  hoy: string,
): {
  vigente: ResumenHorarioUsuario | null;
  proximo: ResumenHorarioUsuario | null;
} {
  let vigente: ResumenHorarioUsuario | null = null;
  let proximo: ResumenHorarioUsuario | null = null;

  for (const a of asignaciones) {
    if (a.validFrom <= hoy && (a.validTo === null || a.validTo > hoy)) {
      if (!vigente || a.validFrom > vigente.validFrom) {
        vigente = {
          horarioId: a.horarioId,
          horarioNombre: a.horarioNombre,
          validFrom: a.validFrom,
        };
      }
    } else if (a.validFrom > hoy) {
      if (!proximo || a.validFrom < proximo.validFrom) {
        proximo = {
          horarioId: a.horarioId,
          horarioNombre: a.horarioNombre,
          validFrom: a.validFrom,
        };
      }
    }
  }

  return { vigente, proximo };
}
