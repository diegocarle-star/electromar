import { NOMBRE_ESTADO_CONSULTA } from "@/lib/consultas/textos";
import type { EstadoConsulta } from "@/lib/consultas";

// Mismos colores que la lista de reportes de los admins.
const COLOR_ESTADO: Record<EstadoConsulta, string> = {
  abierto: "bg-bordo text-white",
  en_curso: "bg-oscuro text-white",
  resuelto: "bg-papel text-ok border border-linea",
};

export function EtiquetaEstado({ estado }: { estado: EstadoConsulta }) {
  return (
    <span className={`inline-block rounded-chico px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${COLOR_ESTADO[estado]}`}>
      {NOMBRE_ESTADO_CONSULTA[estado]}
    </span>
  );
}
