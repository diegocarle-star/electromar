import { NOMBRE_ESTADO } from "@/lib/inasistencias/textos";
import type { EstadoInasistencia } from "@/lib/inasistencias/tipos";

const CLASE: Record<EstadoInasistencia, string> = {
  avisada: "bg-rosa-suave text-bordo border border-borde-atencion",
  justificada: "bg-tinte-ok text-ok border border-borde-ok",
  no_justificada: "bg-tinte-rojo text-error border border-borde-error",
  cancelada: "bg-tinte-neutro text-gris border border-linea",
};

// La pastilla de estado, sin atarse a un módulo (la usan también los permisos por horas).
export function ChipEstado({ tono, children }: { tono: EstadoInasistencia; children: React.ReactNode }) {
  return (
    <span className={`inline-flex h-[22px] items-center rounded-[11px] px-2.5 text-xs font-semibold ${CLASE[tono]}`}>
      {children}
    </span>
  );
}

export function ChipEstadoInasistencia({ estado }: { estado: EstadoInasistencia }) {
  return <ChipEstado tono={estado}>{NOMBRE_ESTADO[estado]}</ChipEstado>;
}
