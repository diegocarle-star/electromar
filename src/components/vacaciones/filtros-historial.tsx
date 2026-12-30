import Link from "next/link";
import { NOMBRE_ESTADO_PEDIDO, TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import { ESTADOS_PEDIDO, type FiltrosVacaciones } from "@/lib/vacaciones/tipos";

// Filtros por URL (formulario GET): solo el id de la persona, el año y el estado.
export function FiltrosHistorial({
  personas,
  anios,
  filtros,
}: {
  personas: readonly { id: string; nombre: string; activo: boolean }[];
  anios: readonly number[];
  filtros: FiltrosVacaciones;
}) {
  const { persona = "", anio = "", estado = "" } = filtros;
  return (
    <form
      method="get"
      action="/admin/vacaciones/historial"
      key={`${persona}|${anio}|${estado}`}
      className="flex flex-wrap items-end gap-3"
      aria-label={T.ariaFiltrar}
    >
      <div>
        <label htmlFor="vac-f-persona" className="mb-1.5 block text-sm font-semibold">
          {T.persona}
        </label>
        <select id="vac-f-persona" name="persona" className="campo min-h-11 w-56" defaultValue={persona}>
          <option value="">{T.todas}</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.activo ? "" : " (inactiva)"}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="vac-f-anio" className="mb-1.5 block text-sm font-semibold">
          {T.anio}
        </label>
        <select id="vac-f-anio" name="anio" className="campo min-h-11 w-32" defaultValue={anio}>
          <option value="">{T.todos}</option>
          {anios.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="vac-f-estado" className="mb-1.5 block text-sm font-semibold">
          {T.estado}
        </label>
        <select id="vac-f-estado" name="estado" className="campo min-h-11 w-44" defaultValue={estado}>
          <option value="">{T.todos}</option>
          {ESTADOS_PEDIDO.map((e) => (
            <option key={e} value={e}>
              {NOMBRE_ESTADO_PEDIDO[e]}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="boton-sec min-h-11">
        {T.filtrar}
      </button>
      {(persona || anio || estado) && (
        <Link href="/admin/vacaciones/historial" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          {T.limpiarFiltros}
        </Link>
      )}
    </form>
  );
}
