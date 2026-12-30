import { ChipEstado } from "@/components/inasistencias/estado-chip";
import { NOMBRE_ESTADO_PERMISO } from "@/lib/permisos-horas/textos";
import type { EstadoPermiso } from "@/lib/permisos-horas/tipos";

// Mismos colores que las inasistencias: pendiente, a favor, en contra y cancelado.
const TONO = { pendiente: "avisada", aprobado: "justificada", rechazado: "no_justificada", cancelado: "cancelada" } as const;

export function ChipEstadoPermiso({ estado }: { estado: EstadoPermiso }) {
  return <ChipEstado tono={TONO[estado]}>{NOMBRE_ESTADO_PERMISO[estado]}</ChipEstado>;
}
