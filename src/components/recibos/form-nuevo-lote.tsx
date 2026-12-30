"use client";

import { useActionState } from "react";
import { crearLote, type Resultado } from "@/app/(portal)/recibos/cargar/acciones";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// Paso 1: período y tipo. Si esa carga ya existe, se abre en vez de duplicarla.
export function FormNuevoLote({ mes, anio }: { mes: number; anio: number }) {
  const [estado, accion, enviando] = useActionState<Resultado, FormData>(crearLote, {});
  return (
    <form action={accion} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="mes" className="mb-1.5 block text-sm font-semibold">Mes</label>
          <select id="mes" name="mes" defaultValue={mes} className="campo">
            {MESES.map((m, i) => (
              <option key={m} value={i + 1}>{m}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="anio" className="mb-1.5 block text-sm font-semibold">Año</label>
          <input id="anio" name="anio" type="number" min={2000} max={2100} defaultValue={anio} required className="campo" />
        </div>
        <div>
          <label htmlFor="tipo" className="mb-1.5 block text-sm font-semibold">Tipo</label>
          <select id="tipo" name="tipo" defaultValue="mensual" className="campo">
            <option value="mensual">Sueldo</option>
            <option value="aguinaldo">Aguinaldo</option>
            <option value="otro">Otro</option>
          </select>
        </div>
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Abriendo…" : "Nueva carga"}
        </button>
      </div>
      <div aria-live="polite">{estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}</div>
    </form>
  );
}
