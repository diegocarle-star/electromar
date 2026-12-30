"use client";

import { useState } from "react";
import type { PersonaAsignable } from "@/lib/admin";

// "Puede asignar tareas" en Usuarios: la casilla y, al marcarla, a quiénes. Va dentro del
// <form> de FormUsuario: los inputs `asignables` viajan con el resto de los datos.
export function PermisoAsignarTareas({
  personas,
  fichaId,
  asignaTareas,
  asignables,
  esAdmin,
  esYo,
}: {
  personas: PersonaAsignable[];
  fichaId?: string; // la ficha que se edita (en el alta no hay)
  asignaTareas: boolean;
  asignables: string[];
  esAdmin: boolean;
  esYo: boolean;
}) {
  const [marcada, setMarcada] = useState(asignaTareas);
  const [elegidas, setElegidas] = useState<Set<string>>(() => new Set(asignables));

  // Activas (menos la propia ficha) y las inactivas que ya estaban marcadas: esas no se pierden al guardar.
  const visibles = personas
    .filter((p) => p.id !== fichaId && (p.activo || asignables.includes(p.id)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  function alternar(id: string) {
    setElegidas((antes) => {
      const ahora = new Set(antes);
      if (!ahora.delete(id)) ahora.add(id);
      return ahora;
    });
  }

  const cantidad = visibles.filter((p) => elegidas.has(p.id)).length;

  return (
    <div className="basis-full">
      <label className="inline-flex items-center gap-2">
        <input type="hidden" name="asignaTareasDisponible" value="1" />
        <input
          type="checkbox"
          name="asignaTareas"
          checked={marcada}
          onChange={(e) => setMarcada(e.target.checked)}
          disabled={esYo}
          className="h-4 w-4 accent-oscuro"
        />
        Puede asignar tareas (crea tareas solo para las personas que marques; ser administrador no hace falta)
      </label>
      {esAdmin && marcada && (
        <p className="mt-1 ml-6 text-sm text-gris">Como administrador ya puede asignar tareas a todos.</p>
      )}
      {marcada && (
        <fieldset className="mt-3 ml-6" disabled={esYo}>
          <legend className="mb-2 text-sm font-semibold">¿A quiénes les puede asignar?</legend>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="boton-sec"
              onClick={() => setElegidas(new Set([...elegidas, ...visibles.filter((p) => p.activo).map((p) => p.id)]))}
            >
              Marcar todas
            </button>
            <button type="button" className="boton-sec" onClick={() => setElegidas(new Set())}>
              Desmarcar todas
            </button>
            <span aria-live="polite" className="text-sm text-gris">
              {cantidad} {cantidad === 1 ? "marcada" : "marcadas"}
            </span>
          </div>
          {visibles.length === 0 ? (
            <p className="text-sm text-gris">No hay otras personas para elegir.</p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {visibles.map((p) => (
                <label key={p.id} className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    name="asignables"
                    value={p.id}
                    checked={elegidas.has(p.id)}
                    onChange={() => alternar(p.id)}
                    className="h-4 w-4 accent-oscuro"
                  />
                  {p.nombre}
                  {!p.activo && <span className="text-sm text-gris">(inactiva)</span>}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
