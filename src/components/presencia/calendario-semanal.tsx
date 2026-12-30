// Calendario semanal de reportes: una fila por persona, un día por columna,
// con el horario y el estado en etiqueta chica.

import { tonoEstadoDia } from "@/lib/presencia/vista";
import { Etiqueta } from "./etiqueta";
import type { FilaSemanal } from "./reportes-tipos";

export function CalendarioSemanal({ calendario }: { calendario: FilaSemanal[] }) {
  return (
    <section className="panel" aria-labelledby="reportes-calendario">
      <h3 id="reportes-calendario" className="subtitulo">
        Calendario semanal
      </h3>
      {calendario.length === 0 ? (
        <p className="aviso mt-3">No hay personas para mostrar.</p>
      ) : (
        <div className="tabla-contenedor mt-3">
          <table className="tabla-presencia w-full min-w-[860px]">
            <thead>
              <tr>
                <th className="col-fija">Persona</th>
                {calendario[0]?.dias.map((d) => (
                  <th key={d.fecha}>{d.etiqueta}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calendario.map((fila) => (
                <tr key={fila.perfil_id}>
                  <td className="col-fija font-semibold text-oscuro">{fila.perfil_nombre}</td>
                  {fila.dias.map((d) => (
                    <td key={d.fecha}>
                      <span className="block text-sm">{d.horario}</span>
                      {/* "Sin horario" ya lo dice la línea de arriba: no se repite como etiqueta. */}
                      {d.estado && d.estadoClave !== "sin_horario" ? (
                        <span className="mt-1 block">
                          <Etiqueta tono={d.estadoClave ? tonoEstadoDia(d.estadoClave) : "neutro"}>{d.estado}</Etiqueta>
                        </span>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
