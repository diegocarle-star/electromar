// Tabla "día a día" de /mi-jornada (últimos 30 días, el más nuevo arriba).

import { duracionMinutos, fechaCorta } from "@/lib/presencia/formato";
import type { FilaDiariaVista } from "@/lib/presencia/materializar";
import { NOMBRE_ESTADO_VISTA, TEXTOS, TEXTOS_MI_JORNADA as T } from "@/lib/presencia/textos";
import { tonoEstadoDia } from "@/lib/presencia/vista";
import { MarcaPermiso } from "@/components/permisos-horas/marca-permiso";
import { Etiqueta } from "./etiqueta";

export function JornadaDiaADia({ filasRecientes }: { filasRecientes: FilaDiariaVista[] }) {
  const filas = [...filasRecientes].reverse();
  return (
    <section className="panel" aria-labelledby="jornada-dia-a-dia">
      <h3 id="jornada-dia-a-dia" className="subtitulo">
        {T.detalleTitulo}
      </h3>
      {filas.length === 0 ? (
        <p className="aviso mt-3">{TEXTOS.sinDatos}</p>
      ) : (
        <div className="tabla-contenedor mt-3">
          <table className="tabla-presencia w-full min-w-[460px]">
            <thead>
              <tr>
                <th className="col-fija">{T.fecha}</th>
                <th>{T.estadoDia}</th>
                <th>{T.horas}</th>
                <th className="num">{T.cumplimiento}</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.fecha}>
                  <td className="col-fija whitespace-nowrap font-semibold text-oscuro">{fechaCorta(f.fecha)}</td>
                  <td>
                    <span className="inline-flex flex-wrap items-center gap-1">
                      <Etiqueta tono={tonoEstadoDia(f.estado)}>{NOMBRE_ESTADO_VISTA[f.estado] ?? f.estado}</Etiqueta>
                      <MarcaPermiso permisos={f.permisos} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap">
                    {f.minutos_esperados > 0 ? T.horasDe(duracionMinutos(f.minutos_total), duracionMinutos(f.minutos_esperados)) : duracionMinutos(f.minutos_total)}
                  </td>
                  <td className="num">{f.cumplimiento_pct == null ? TEXTOS.cumplimientoSinEsperado : TEXTOS.cumplimientoPct(f.cumplimiento_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
