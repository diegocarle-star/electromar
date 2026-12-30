// Una persona de la lista en vivo: datos ya armados + las dos presentaciones
// (fila de tabla desde 900 px, tarjeta en el celular). Solo presentación.

import type { Alerta, FilaViva } from "@/lib/presencia/alertas";
import { partesEnZona } from "@/lib/presencia/fechas";
import { duracionMinutos } from "@/lib/presencia/formato";
import type { HorarioDelDia } from "@/lib/presencia/tipos";
import { NOMBRE_ESTADO_VIVO, TEXTOS, TEXTOS_ALERTAS, TEXTOS_VIVA } from "@/lib/presencia/textos";
import {
  avisoComoMarca,
  avisoQueReemplaza,
  iniciales,
  permisoComoMarca,
  permisoQueReemplaza,
  tonoAviso,
  tonoEstadoVivo,
} from "@/lib/presencia/vista";
import { TEXTOS_PERMISOS } from "@/lib/permisos-horas/textos";
import { ETIQUETA_DIA_CUBIERTO } from "@/lib/inasistencias/textos";
import { Etiqueta } from "./etiqueta";

const MS_MINUTO = 60_000;

export type PersonaVista = {
  fila: FilaViva;
  alertas: Alerta[];
};

const dos = (n: number) => String(n).padStart(2, "0");

function horaAR(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return null;
  const p = partesEnZona(instante);
  return `${dos(p.hora)}:${dos(p.minuto)}`;
}

function horarioLabel(horario: HorarioDelDia | null): string {
  if (!horario) return TEXTOS_VIVA.horarioSinHorario;
  if (horario.tipo === "libre") return TEXTOS_VIVA.horarioDiaLibre;
  if (horario.tipo === "feriado") return TEXTOS_VIVA.horarioFeriado;
  const extra = horario.tolerancia_llegada_min > 0 ? ` · +${horario.tolerancia_llegada_min} min` : "";
  return `${horario.entrada}–${horario.salida}${extra}`;
}

export function armarPersona(fila: FilaViva, alertas: Alerta[]): PersonaVista {
  return { fila, alertas };
}

function Persona({ fila }: { fila: FilaViva }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <span className="iniciales" aria-hidden="true">
        {iniciales(fila.nombre)}
      </span>
      <span className="min-w-0">
        <span className="block break-words font-semibold text-oscuro">{fila.nombre}</span>
        {fila.usuario ? <span className="block break-words text-sm text-gris">{fila.usuario}</span> : null}
        {fila.area ? <span className="block break-words text-sm text-gris">{fila.area}</span> : null}
      </span>
    </span>
  );
}

// Quien avisó y no está conectada ve el aviso en lugar de "Ausente"; si está
// conectada, su estado de siempre y una marca chica de que avisó.
function Estado({ persona }: { persona: PersonaVista }) {
  const { fila } = persona;
  const reemplaza = avisoQueReemplaza(fila);
  const marca = avisoComoMarca(fila);
  const dePermiso = permisoQueReemplaza(fila);
  const marcaPermiso = permisoComoMarca(fila);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {reemplaza ? (
        <Etiqueta tono={tonoAviso(reemplaza)} punto>
          {ETIQUETA_DIA_CUBIERTO[reemplaza]}
        </Etiqueta>
      ) : dePermiso ? (
        <Etiqueta tono="suave" punto>
          {TEXTOS_PERMISOS.dePermisoHasta(dePermiso)}
        </Etiqueta>
      ) : (
        <Etiqueta tono={tonoEstadoVivo(fila.estado)} punto>
          {NOMBRE_ESTADO_VIVO[fila.estado] ?? fila.estado}
        </Etiqueta>
      )}
      {marca ? <Etiqueta tono="suave">{ETIQUETA_DIA_CUBIERTO[marca]}</Etiqueta> : null}
      {marcaPermiso ? <Etiqueta tono="suave">{TEXTOS_PERMISOS.dePermisoHasta(marcaPermiso)}</Etiqueta> : null}
    </span>
  );
}

function Alertas({ alertas }: { alertas: Alerta[] }) {
  if (alertas.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {alertas.map((a) => (
        <Etiqueta key={a.tipo} tono="error">
          {a.tipo === "A1" ? TEXTOS_ALERTAS.tituloA1 : TEXTOS_ALERTAS.tituloA2}
        </Etiqueta>
      ))}
    </span>
  );
}

function Conexion({ fila }: { fila: FilaViva }) {
  const desde = horaAR(fila.conexion_en);
  if (!desde) return <span className="text-gris">{TEXTOS_VIVA.sinDatos}</span>;
  const duracion = fila.tiempo_conectado_ms == null ? null : duracionMinutos(fila.tiempo_conectado_ms / MS_MINUTO);
  return (
    <span>
      {TEXTOS_VIVA.desde} {desde}
      {duracion ? ` · ${duracion}` : ""}
    </span>
  );
}

function Ubicacion({ fila }: { fila: FilaViva }) {
  const ciudad = fila.sesion?.ciudad ?? null;
  const fuente = fila.sesion?.fuente ?? "ninguna";
  const sinNada = !ciudad && fuente !== "gps" && fuente !== "ip";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {ciudad ? <span>{ciudad}</span> : sinNada ? <span className="text-gris">{TEXTOS.sinUbicacion}</span> : null}
      {fuente === "gps" ? <Etiqueta tono="ok">GPS</Etiqueta> : null}
      {fuente === "ip" ? <Etiqueta tono="neutro">IP</Etiqueta> : null}
    </span>
  );
}

export function FilaTabla({ persona }: { persona: PersonaVista }) {
  const { fila, alertas } = persona;
  return (
    <tr>
      <td className="col-fija">
        <Persona fila={fila} />
      </td>
      <td>
        <Estado persona={persona} />
      </td>
      <td>{alertas.length > 0 ? <Alertas alertas={alertas} /> : <span className="text-gris">{TEXTOS_VIVA.sinDatos}</span>}</td>
      <td>
        <Conexion fila={fila} />
      </td>
      <td>
        <Ubicacion fila={fila} />
      </td>
      <td className="whitespace-nowrap">{horarioLabel(fila.horario)}</td>
    </tr>
  );
}

export function TarjetaPersona({ persona }: { persona: PersonaVista }) {
  const { fila, alertas } = persona;
  return (
    <li className={`fila-tarjeta ${alertas.length > 0 ? "fila-tarjeta-alerta" : ""}`}>
      <div className="grid w-full gap-3">
        <Persona fila={fila} />
        <div className="flex flex-wrap items-center gap-2">
          <Estado persona={persona} />
          <Alertas alertas={alertas} />
        </div>
        <dl className="grid gap-1 text-sm">
          <div className="flex flex-wrap gap-x-2">
            <dt className="sr-only">{TEXTOS_VIVA.horaConexion}</dt>
            <dd>
              <Conexion fila={fila} />
            </dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt className="sr-only">{TEXTOS_VIVA.columnaUbicacion}</dt>
            <dd>
              <Ubicacion fila={fila} />
            </dd>
          </div>
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-gris">{TEXTOS_VIVA.horarioDelDia}:</dt>
            <dd>{horarioLabel(fila.horario)}</dd>
          </div>
        </dl>
      </div>
    </li>
  );
}
