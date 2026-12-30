import { cambiarEstadoReporte } from "@/app/(portal)/admin/reportes/acciones";
import type { EstadoConsulta, FiltroAdmin } from "@/lib/consultas";

// Qué botones mostrar según el estado actual (los mismos que tenía la
// lista de reportes).
const ACCIONES: Record<EstadoConsulta, { estado: EstadoConsulta; texto: string }[]> = {
  abierto: [
    { estado: "en_curso", texto: "Marcar en curso" },
    { estado: "resuelto", texto: "Marcar resuelta" },
  ],
  en_curso: [{ estado: "resuelto", texto: "Marcar resuelta" }],
  resuelto: [{ estado: "abierto", texto: "Reabrir" }],
};

// Formularios sin campos que escriba la persona (solo ocultos): acá
// <form action> está bien, no hay nada que se pueda perder al resetear.
export function BotonesEstado({ id, estado, filtro }: { id: number; estado: EstadoConsulta; filtro: FiltroAdmin }) {
  return (
    <div className="flex flex-wrap gap-3">
      {ACCIONES[estado].map((a) => (
        <form key={a.estado} action={cambiarEstadoReporte}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="estado" value={a.estado} />
          <input type="hidden" name="filtro" value={filtro} />
          <button type="submit" className="boton-sec min-h-11">
            {a.texto}
          </button>
        </form>
      ))}
    </div>
  );
}
