import { SeccionArchivos, SeccionHistorial } from "@/components/inasistencias/detalle-secciones";
import { NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { cuandoPermiso } from "@/lib/permisos-horas/formato";
import { NOMBRE_EVENTO_PERMISO, TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import type { PermisoHoras } from "@/lib/permisos-horas/tipos";
import { ChipEstadoPermiso } from "./estado-chip";

// Datos, comprobantes e historial de un permiso. Lo usan el empleado y el
// administrador; las acciones de cada uno van como `children`.
export function DetallePermiso({
  permiso: p,
  comoAdmin,
  children,
}: {
  permiso: PermisoHoras;
  comoAdmin: boolean;
  children?: React.ReactNode;
}) {
  const resuelto = p.estado === "aprobado" || p.estado === "rechazado";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="perm-titulo" tabIndex={-1} className="titulo">
          {comoAdmin && p.perfilNombre ? T.permisosDe(p.perfilNombre) : T.tituloPestana}
        </h2>
        <ChipEstadoPermiso estado={p.estado} />
      </div>

      <section aria-labelledby="perm-datos" className="panel">
        <h3 id="perm-datos" className="subtitulo">
          {T.datos}
        </h3>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-gris">{T.horario}</dt>
            <dd>{cuandoPermiso(p.fecha, p.desde, p.hasta)}</dd>
          </div>
          <div>
            <dt className="font-semibold text-gris">{TI.motivo}</dt>
            <dd>{NOMBRE_MOTIVO[p.motivo]}</dd>
          </div>
          {p.comentario && (
            <div className="sm:col-span-2">
              <dt className="font-semibold text-gris">{TI.comentario}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{p.comentario}</dd>
            </div>
          )}
          {p.cargadoPor !== p.perfilId && (
            <div>
              <dt className="font-semibold text-gris">{T.cargadoPor}</dt>
              <dd>{p.cargadoPorNombre}</dd>
            </div>
          )}
          {resuelto && p.resueltoPorNombre && (
            <div>
              <dt className="font-semibold text-gris">{T.resueltoPor}</dt>
              <dd>{p.resueltoPorNombre}</dd>
            </div>
          )}
          {resuelto && p.motivoResolucion && (
            <div className="sm:col-span-2">
              <dt className="font-semibold text-gris">{TI.motivoDecision}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{p.motivoResolucion}</dd>
            </div>
          )}
        </dl>
      </section>

      <SeccionArchivos
        titulo={T.comprobante}
        vacio={T.sinComprobante}
        rutaBase="/inasistencias/archivos/permiso"
        archivos={p.archivos}
      />

      {children}

      <SeccionHistorial eventos={p.eventos.map((e) => ({ ...e, titulo: NOMBRE_EVENTO_PERMISO[e.tipo] }))} />
    </div>
  );
}
