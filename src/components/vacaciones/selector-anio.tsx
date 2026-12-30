import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

export function SelectorAnio({ accion, anio, anios }: { accion: string; anio: number; anios: readonly number[] }) {
  return (
    <form method="get" action={accion} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="vac-anio" className="mb-1.5 block text-sm font-semibold">
          {T.anio}
        </label>
        {/* key: al cambiar de año desde un enlace, el select muestra el nuevo. */}
        <select key={anio} id="vac-anio" name="anio" className="campo min-h-11 w-32" defaultValue={anio}>
          {anios.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="boton-sec min-h-11">
        {T.ver}
      </button>
    </form>
  );
}
