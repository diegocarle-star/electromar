import { tamanoLegible } from "@/lib/coberturas/adjuntos";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { ArchivoInasistencia } from "@/lib/inasistencias/tipos";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";

// Archivos e historial de un detalle. Los usan los avisos de inasistencia y los permisos por horas.
export function SeccionArchivos({
  titulo,
  vacio,
  rutaBase,
  archivos,
}: {
  titulo: string;
  vacio: string;
  rutaBase: string;
  archivos: readonly ArchivoInasistencia[];
}) {
  return (
    <section aria-labelledby="ina-archivos" className="panel">
      <h3 id="ina-archivos" className="subtitulo">
        {titulo}
      </h3>
      {archivos.length === 0 ? (
        <p className="mt-3 text-sm text-gris">{vacio}</p>
      ) : (
        <ul className="mt-3 divide-y divide-linea-suave text-sm">
          {archivos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="[overflow-wrap:anywhere]">
                {a.nombre} <span className="text-gris">({tamanoLegible(a.bytes)})</span>
                <span className="ml-2 text-gris">{fechaHoraLargaAR(a.creadoEn)}</span>
              </span>
              <a
                href={`${rutaBase}/${a.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="boton-sec chico min-h-11"
                aria-label={T.abrirNueva(a.nombre)}
              >
                {T.abrirArchivo}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SeccionHistorial({
  eventos,
}: {
  eventos: readonly { id: number; titulo: string; motivo: string | null; autorNombre: string | null; creadoEn: string }[];
}) {
  return (
    <section aria-labelledby="ina-historial" className="panel">
      <h3 id="ina-historial" className="subtitulo">
        {T.historial}
      </h3>
      <ol className="mt-3 space-y-3 text-sm">
        {eventos.map((e) => (
          <li key={e.id}>
            <p>
              <span className="font-semibold">{e.titulo}</span>
              {e.autorNombre ? <span className="text-gris"> · {e.autorNombre}</span> : null}
              <span className="text-gris"> · {fechaHoraLargaAR(e.creadoEn)}</span>
            </p>
            {e.motivo && <p className="whitespace-pre-wrap text-gris [overflow-wrap:anywhere]">{e.motivo}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
