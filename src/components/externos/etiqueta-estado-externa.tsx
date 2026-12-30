import type { EstadoConsultaExterna } from "@/lib/externos/estado";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

const COLOR_ESTADO: Record<EstadoConsultaExterna, string> = {
  abierta: "bg-bordo text-white",
  finalizada: "bg-papel text-ok border border-linea",
};

export function EtiquetaEstadoExterna({ estado }: { estado: EstadoConsultaExterna }) {
  const etiqueta = estado === "abierta" ? TEXTOS_EXTERNOS.estadoAbierta : TEXTOS_EXTERNOS.estadoFinalizada;
  return (
    <span className={`inline-block rounded-chico px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${COLOR_ESTADO[estado]}`}>
      {etiqueta}
    </span>
  );
}
