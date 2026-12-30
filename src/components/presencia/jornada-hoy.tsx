// Tarjeta "Hoy" de /mi-jornada: estado grande, barra de avance, entrada y
// última actividad, y los últimos 7 días como casilleros. Solo datos propios.

import { fechaCorta, duracionMinutos, horaVisible } from "@/lib/presencia/formato";
import { sumarDiasISO } from "@/lib/presencia/fechas";
import type { FilaDiariaVista } from "@/lib/presencia/materializar";
import { NOMBRE_ESTADO_VISTA, NOMBRE_ESTADO_VIVO, TEXTOS_MI_JORNADA as T } from "@/lib/presencia/textos";
import type { EstadoVista } from "@/lib/inasistencias/tipos";
import type { EstadoVivo, HorarioDelDia } from "@/lib/presencia/tipos";
import { avisoQueReemplaza, esAvisoDeDia, progresoPct, tonoEstadoDia, tonoEstadoVivo } from "@/lib/presencia/vista";
import { MarcaPermiso } from "@/components/permisos-horas/marca-permiso";
import { Etiqueta } from "./etiqueta";

const DIAS_CASILLEROS = 7;

// Signo corto del casillero: refuerza el color con una forma distinta por tipo de estado.
const SIGNO_ESTADO: Record<EstadoVista, string> = {
  a_tiempo: "✓",
  llegada_tarde: "!",
  salida_anticipada: "!",
  incompleto: "!",
  ausente: "✕",
  en_curso: "…",
  libre: "–",
  feriado: "–",
  sin_horario: "–",
  aviso: "A",
  justificada: "J",
  no_justificada: "✕",
  vacaciones: "V",
};

function horarioHoyLabel(horario: HorarioDelDia | null): string {
  if (!horario) return T.sinHorarioHoy;
  if (horario.tipo === "libre") return T.horarioLibre;
  if (horario.tipo === "feriado") return T.horarioFeriado;
  return `${horario.entrada}–${horario.salida}`;
}

function BarraAvance({ dia }: { dia: FilaDiariaVista }) {
  const esperados = Math.round(dia.minutos_esperados);
  const pct = progresoPct(dia.minutos_total, dia.minutos_esperados);
  if (pct === null) return null; // sin horario, sin barra
  const hechos = Math.min(Math.max(0, Math.round(dia.minutos_total)), esperados);
  const texto = T.horasDe(duracionMinutos(dia.minutos_total), duracionMinutos(esperados));
  return (
    <div className="mt-4">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-oscuro">{texto}</span>
        <span className="text-gris">{pct} %</span>
      </div>
      <div className="progreso" role="progressbar" aria-label={T.progresoHoy} aria-valuemin={0} aria-valuemax={esperados} aria-valuenow={hechos} aria-valuetext={texto}>
        <span className="progreso-relleno" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Casilleros({ filas, hoy }: { filas: FilaDiariaVista[]; hoy: string }) {
  const porFecha = new Map(filas.map((f) => [f.fecha, f]));
  const fechas = Array.from({ length: DIAS_CASILLEROS }, (_, i) => sumarDiasISO(hoy, i - (DIAS_CASILLEROS - 1)));
  return (
    <ul className="casilleros mt-3">
      {fechas.map((fecha) => {
        const fila = porFecha.get(fecha);
        const nombre = fila ? (NOMBRE_ESTADO_VISTA[fila.estado] ?? fila.estado) : T.sinRegistro;
        const tono = fila ? tonoEstadoDia(fila.estado) : "suave";
        const [diaSemana = ""] = fechaCorta(fecha).split(" ");
        return (
          <li key={fecha} className={`casillero casillero-${tono}`} aria-label={`${fechaCorta(fecha)}: ${nombre}`} title={nombre}>
            <span className="casillero-dia" aria-hidden="true">
              {diaSemana}
            </span>
            <span className="casillero-numero" aria-hidden="true">
              {fecha.slice(8, 10)}
            </span>
            <span className="casillero-signo" aria-hidden="true">
              {fila ? SIGNO_ESTADO[fila.estado] : "–"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function JornadaHoy({
  estadoVivo,
  conSesion,
  horarioHoy,
  diaHoy,
  filasRecientes,
  hoy,
}: {
  estadoVivo: EstadoVivo;
  conSesion: boolean; // hay una sesión de presencia (para distinguir "todavía no empezó")
  horarioHoy: HorarioDelDia | null;
  diaHoy: FilaDiariaVista | null;
  filasRecientes: FilaDiariaVista[];
  hoy: string;
}) {
  const mostrarEstadoDia = diaHoy && diaHoy.estado !== "en_curso" && diaHoy.estado !== "sin_horario";
  return (
    <section className="panel" aria-labelledby="jornada-hoy">
      <h3 id="jornada-hoy" className="subtitulo">
        {T.hoy}
      </h3>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        {/* Con aviso y sin conexión, el aviso ocupa el lugar de "Ausente hoy". */}
        {!(diaHoy && esAvisoDeDia(diaHoy.estado) && avisoQueReemplaza({ estado: estadoVivo, sesion: conSesion ? {} : null, aviso_hoy: diaHoy.estado })) ? (
          <Etiqueta tono={tonoEstadoVivo(estadoVivo)} punto grande>
            {NOMBRE_ESTADO_VIVO[estadoVivo] ?? estadoVivo}
          </Etiqueta>
        ) : null}
        {mostrarEstadoDia ? <Etiqueta tono={tonoEstadoDia(diaHoy.estado)}>{NOMBRE_ESTADO_VISTA[diaHoy.estado]}</Etiqueta> : null}
        <MarcaPermiso permisos={diaHoy?.permisos} />
        <span className="text-sm text-gris">
          {T.horarioHoy}: <span className="font-semibold text-oscuro">{horarioHoyLabel(horarioHoy)}</span>
        </span>
      </div>

      {diaHoy ? (
        <>
          <BarraAvance dia={diaHoy} />
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-gris">{T.entradaHoy}</dt>
              <dd className="text-base font-semibold text-oscuro">{horaVisible(diaHoy.primera_vista, T.sinDatos)}</dd>
            </div>
            <div>
              <dt className="text-gris">{T.ultimaActividad}</dt>
              <dd className="text-base font-semibold text-oscuro">{horaVisible(diaHoy.ultima_vista, T.sinDatos)}</dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="aviso mt-4">{T.sinDiaHoy}</p>
      )}

      <h4 className="mt-5 text-sm font-semibold text-oscuro">{T.ultimosDias}</h4>
      <Casilleros filas={filasRecientes} hoy={hoy} />
    </section>
  );
}
