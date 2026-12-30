"use client";

import { useState } from "react";
import type { ExternoItem } from "@/lib/admin";

export function PermisoConsultasExternos({
  externos,
  consultasExternos = false,
  asignados = [],
  esAdmin = false,
  esYo = false,
}: {
  externos: ExternoItem[];
  consultasExternos?: boolean;
  asignados?: number[];
  esAdmin?: boolean;
  esYo?: boolean;
}) {
  const [puede, setPuede] = useState(consultasExternos);
  const [elegidos, setElegidos] = useState<Set<number>>(() => new Set(asignados));

  const visibles = externos.filter((e) => e.activo || elegidos.has(e.id));

  const alternar = (id: number) => {
    setElegidos((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });
  };

  return (
    <div className="w-full space-y-2">
      <input type="hidden" name="consultasExternosDisponible" value="1" />
      <label className="inline-flex items-center gap-2">
        <input
          type="checkbox"
          name="consultasExternos"
          checked={puede}
          disabled={esYo}
          onChange={(e) => setPuede(e.target.checked)}
          className="h-4 w-4 accent-oscuro"
        />
        <span>
          Consultas a externos (abre, responde, finaliza y reabre consultas con las organizaciones asignadas
          {esAdmin ? "; como administrador igual ves todas en supervisión" : ""})
        </span>
      </label>

      {puede && (
        <div className="ml-6 rounded-medio border border-linea-suave bg-fondo/50 p-3">
          {visibles.length === 0 ? (
            <p className="text-sm text-gris">
              Primero agregá una organización externa abajo en “Externos” para poder asignarla.
            </p>
          ) : (
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {visibles.map((ext) => (
                <label key={ext.id} className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="externosAsignados"
                    value={ext.id}
                    checked={elegidos.has(ext.id)}
                    disabled={esYo}
                    onChange={() => alternar(ext.id)}
                    className="h-4 w-4 accent-oscuro"
                  />
                  <span>
                    {ext.nombre}
                    {!ext.activo ? " (inactiva)" : ""}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
