import { NOMBRE_ESTADO_HISTORIAL } from "@/lib/coberturas/formularios/ficha-textos";
import type { EstadoSolicitud } from "@/lib/coberturas/formularios/tipos";

// El estado de una solicitud, siempre escrito y con un signo (nunca solo el color).
const ESTILO: Record<EstadoSolicitud, { clase: string; signo: string }> = {
  pendiente: { clase: "border-borde-atencion bg-rosa-suave text-bordo", signo: "…" },
  autorizado: { clase: "border-borde-ok bg-tinte-ok text-ok", signo: "✓" },
  rechazado: { clase: "border-borde-error bg-tinte-rojo text-error", signo: "✕" },
  cancelado: { clase: "border-linea bg-tinte-neutro text-gris", signo: "–" },
};

export function EtiquetaSolicitud({ estado }: { estado: EstadoSolicitud }) {
  const { clase, signo } = ESTILO[estado];
  return (
    <span className={`inline-flex h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold whitespace-nowrap ${clase}`}>
      <span aria-hidden="true">{signo}</span>
      {NOMBRE_ESTADO_HISTORIAL[estado]}
    </span>
  );
}
