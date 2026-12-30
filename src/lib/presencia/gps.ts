// Decisión pura de adquisición GPS. Con GPS obligatorio 24/7 (15/12), el
// cliente conserva la primera solicitud al entrar y, como máximo cada 5 min,
// vuelve a pedir una posición siempre que la pestaña esté visible y sin otra
// solicitud en curso (también fuera de horario laboral).

export const REFRESCO_GPS_MS = 5 * 60_000;

export type DecisionGps = {
  ahoraMs: number;
  ultimaSolicitudMs: number | null;
  visible: boolean;
  enHorario?: boolean;
  enCurso: boolean;
};

export function correspondeSolicitarGps(decision: DecisionGps): boolean {
  if (!decision.visible || decision.enCurso) return false;
  if (!Number.isFinite(decision.ahoraMs)) return false;
  if (decision.ultimaSolicitudMs == null) return true;
  if (!Number.isFinite(decision.ultimaSolicitudMs)) return false;
  const transcurrido = decision.ahoraMs - decision.ultimaSolicitudMs;
  return transcurrido >= REFRESCO_GPS_MS;
}
