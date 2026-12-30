// Horario vigente de /mi-jornada como fila L M M J V S D, con el historial de
// asignaciones y las excepciones plegables. Solo datos propios.

import { Desplegable } from "@/components/desplegable";
import { fechaVisible } from "@/lib/presencia/formato";
import { INICIALES_DIA, TEXTOS_MI_JORNADA as T } from "@/lib/presencia/textos";
import { Etiqueta } from "./etiqueta";
import type { AsignacionJornada, ExcepcionJornada, HorarioVigenteJornada } from "./jornada-tipos";

function SemanaVigente({ horario }: { horario: HorarioVigenteJornada }) {
  const porDia = new Map(horario.dias.map((d) => [d.dia, d]));
  return (
    <ul className="semana mt-3">
      {INICIALES_DIA.map((letra, i) => {
        const dia = i + 1;
        const nombre = T.diasSemana[i] ?? `Día ${dia}`;
        const horas = porDia.get(dia);
        return (
          <li
            key={dia}
            className={`semana-dia ${horas ? "" : "semana-dia-apagado"}`}
            aria-label={horas ? `${nombre}: ${horas.entrada} a ${horas.salida}` : `${nombre}: ${T.noTrabaja}`}
          >
            <span className="semana-dia-letra" aria-hidden="true">
              {letra}
            </span>
            {horas ? (
              <>
                <span aria-hidden="true">{horas.entrada}</span>
                <span aria-hidden="true">{horas.salida}</span>
              </>
            ) : (
              <span aria-hidden="true">{T.libreCorto}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Condiciones({ horario }: { horario: HorarioVigenteJornada }) {
  const almuerzo =
    horario.almuerzo_desde && horario.almuerzo_hasta
      ? `${horario.almuerzo_desde}–${horario.almuerzo_hasta} · ${horario.descontar_almuerzo ? T.almuerzoSi : T.almuerzoNo}`
      : T.almuerzoSinFranja;
  return (
    <p className="mt-3 text-sm text-gris">
      {T.toleranciaLlegada}: {T.minutos(horario.tolerancia_llegada_min)} · {T.toleranciaSalida}: {T.minutos(horario.tolerancia_salida_min)} · {T.almuerzo}: {almuerzo}
    </p>
  );
}

function Asignaciones({ asignaciones }: { asignaciones: AsignacionJornada[] }) {
  if (asignaciones.length === 0) return <p className="aviso">{T.sinAsignaciones}</p>;
  return (
    <ul className="grid gap-2">
      {asignaciones.map((a) => (
        <li key={`${a.horario_id}|${a.valid_from}`} className="fila-tarjeta">
          <span className="font-semibold text-oscuro">{a.horario_nombre}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-gris">
            {T.desde} {fechaVisible(a.valid_from)} · {a.valid_to_inclusivo ? `${T.hasta} ${fechaVisible(a.valid_to_inclusivo)}` : T.sinFin}
            {a.vigente ? <Etiqueta tono="ok">{T.vigente}</Etiqueta> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Excepciones({ excepciones }: { excepciones: ExcepcionJornada[] }) {
  if (excepciones.length === 0) return <p className="aviso">{T.sinExcepciones}</p>;
  return (
    <ul className="grid gap-2">
      {excepciones.map((e) => (
        <li key={e.fecha} className="fila-tarjeta">
          <span className="font-semibold text-oscuro">{fechaVisible(e.fecha)}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-gris">
            <Etiqueta tono={e.tipo === "trabaja" ? "atencion" : "suave"}>{T.tiposExcepcion[e.tipo] ?? e.tipo}</Etiqueta>
            {e.tipo === "trabaja" && e.entrada && e.salida ? `${e.entrada}–${e.salida}` : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function JornadaHorario({
  horarioVigente,
  asignacionVigente,
  asignaciones,
  excepciones,
}: {
  horarioVigente: HorarioVigenteJornada | null;
  asignacionVigente: AsignacionJornada | null;
  asignaciones: AsignacionJornada[];
  excepciones: ExcepcionJornada[];
}) {
  return (
    <section className="panel" aria-labelledby="jornada-horario">
      <h3 id="jornada-horario" className="subtitulo">
        {T.horarioVigente}
      </h3>
      {!horarioVigente ? (
        <p className="aviso mt-3">{T.sinHorarioAsignado}</p>
      ) : (
        <>
          <p className="mt-2 text-sm">
            <span className="font-semibold text-oscuro">{horarioVigente.nombre}</span>
            {asignacionVigente ? (
              <span className="text-gris">
                {" "}
                · {T.desde} {fechaVisible(asignacionVigente.valid_from)} ·{" "}
                {asignacionVigente.valid_to_inclusivo ? `${T.hasta} ${fechaVisible(asignacionVigente.valid_to_inclusivo)}` : T.sinFin}
              </span>
            ) : null}
          </p>
          {horarioVigente.dias.length > 0 ? <SemanaVigente horario={horarioVigente} /> : null}
          <Condiciones horario={horarioVigente} />
        </>
      )}
      <div className="mt-5 grid gap-3">
        <Desplegable titulo={T.historialAsignaciones} resumen={T.cantidadAsignaciones(asignaciones.length)}>
          <Asignaciones asignaciones={asignaciones} />
        </Desplegable>
        <Desplegable titulo={T.excepciones} resumen={T.cantidadExcepciones(excepciones.length)}>
          <Excepciones excepciones={excepciones} />
        </Desplegable>
      </div>
    </section>
  );
}
