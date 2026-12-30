"use client";

// Días de un horario: 7 botones redondos L M M J V S D, un interruptor "Mismo
// horario todos los días" (prendido por defecto) con una sola entrada y salida,
// y, apagado, una entrada y salida por cada día elegido.

import { INICIALES_DIA } from "@/lib/presencia/textos";
import type { DiaEditable, HorarioComun } from "@/lib/presencia/vista";
import { etiquetaDia } from "./comun";

export function SelectorDias({
  idBase,
  dias,
  mismoHorario,
  comun,
  alAlternarDia,
  alCambiarMismo,
  alCambiarComun,
  alCambiarDia,
}: {
  idBase: string;
  dias: DiaEditable[];
  mismoHorario: boolean;
  comun: HorarioComun;
  alAlternarDia: (dia: number) => void;
  alCambiarMismo: (mismo: boolean) => void;
  alCambiarComun: (cambios: Partial<HorarioComun>) => void;
  alCambiarDia: (dia: number, cambios: Partial<DiaEditable>) => void;
}) {
  const activos = dias.filter((d) => d.activo);
  return (
    <fieldset className="mt-6 min-w-0">
      <legend className="mb-2 text-sm font-semibold">Días de la semana</legend>
      <div className="flex flex-wrap gap-2">
        {dias.map((d) => (
          <button
            key={d.dia}
            type="button"
            className="dia-boton"
            aria-pressed={d.activo}
            aria-label={etiquetaDia(d.dia)}
            onClick={() => alAlternarDia(d.dia)}
          >
            {INICIALES_DIA[d.dia - 1]}
          </button>
        ))}
      </div>

      <label className="mt-4 flex min-h-[44px] items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          role="switch"
          className="interruptor"
          checked={mismoHorario}
          onChange={(e) => alCambiarMismo(e.target.checked)}
        />
        Mismo horario todos los días
      </label>

      {activos.length === 0 ? (
        <p className="mt-2 text-sm text-gris">Elegí al menos un día para cargar el horario.</p>
      ) : mismoHorario ? (
        <div className="mt-2 grid gap-4 sm:max-w-md sm:grid-cols-2">
          <div>
            <label htmlFor={`${idBase}-comun-entrada`} className="mb-1.5 block text-sm font-semibold">
              Entrada
            </label>
            <input id={`${idBase}-comun-entrada`} type="time" value={comun.entrada} onChange={(e) => alCambiarComun({ entrada: e.target.value })} className="campo w-full" />
          </div>
          <div>
            <label htmlFor={`${idBase}-comun-salida`} className="mb-1.5 block text-sm font-semibold">
              Salida
            </label>
            <input id={`${idBase}-comun-salida`} type="time" value={comun.salida} onChange={(e) => alCambiarComun({ salida: e.target.value })} className="campo w-full" />
          </div>
        </div>
      ) : (
        <ul className="mt-3 grid gap-2">
          {activos.map((d) => (
            <li key={d.dia} className="fila-tarjeta">
              <span className="w-28 font-semibold text-oscuro">{etiquetaDia(d.dia)}</span>
              <span className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm">
                  Entrada
                  <input
                    type="time"
                    value={d.entrada}
                    onChange={(e) => alCambiarDia(d.dia, { entrada: e.target.value })}
                    className="campo"
                    aria-label={`Entrada ${etiquetaDia(d.dia)}`}
                  />
                </label>
                <label className="inline-flex items-center gap-2 text-sm">
                  Salida
                  <input
                    type="time"
                    value={d.salida}
                    onChange={(e) => alCambiarDia(d.dia, { salida: e.target.value })}
                    className="campo"
                    aria-label={`Salida ${etiquetaDia(d.dia)}`}
                  />
                </label>
              </span>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
