import { claseSemaforo, type ColorSemaforo } from "@/lib/coberturas/cronicidad";
import { NOMBRE_ESTADO_CRONICIDAD, type EstadoCronicidad } from "@/lib/coberturas/textos";

// El semáforo del formulario de cronicidad: el estado SIEMPRE va escrito (y con
// un signo), nunca solo el color. Los colores son los del portal (DESIGN.md):
// ok, atención (rosa), error y neutro. El portal no tiene amarillo: "amarillo"
// (por vencer, sin dato) va en el tono de atención.
const ESTILO: Record<ColorSemaforo, { clase: string; signo: string }> = {
  verde: { clase: "border-borde-ok bg-tinte-ok text-ok", signo: "✓" },
  amarillo: { clase: "border-borde-atencion bg-rosa-suave text-bordo", signo: "!" },
  rojo: { clase: "border-borde-error bg-tinte-rojo text-error", signo: "✕" },
  gris: { clase: "border-linea bg-tinte-neutro text-gris", signo: "–" },
};

export function EtiquetaEstado({ estado }: { estado: EstadoCronicidad }) {
  const { clase, signo } = ESTILO[claseSemaforo(estado)];
  return (
    <span className={`inline-flex h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold whitespace-nowrap ${clase}`}>
      <span aria-hidden="true">{signo}</span>
      {NOMBRE_ESTADO_CRONICIDAD[estado]}
    </span>
  );
}
