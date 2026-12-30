import { NOMBRE_EVENTO, NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { Inasistencia } from "@/lib/inasistencias/tipos";
import { ChipEstadoInasistencia } from "./estado-chip";
import { SeccionArchivos, SeccionHistorial } from "./detalle-secciones";
import { cantidadDias, rangoTexto } from "./formato";

// ¿Hay un pedido de certificado todavía sin atender? (no cancelada y sin archivos posteriores)
export function certificadoPendiente(i: Inasistencia): boolean {
  const pedido = i.certificadoPedidoEn;
  return Boolean(pedido) && i.estado !== "cancelada" && i.archivos.every((a) => a.creadoEn < pedido!);
}

// Datos, archivos e historial de un aviso. Lo usan el empleado y el administrador;
// las acciones de cada uno van como `children`. Todo se lee con la sesión de quien mira.
export function DetalleInasistencia({
  inasistencia: i,
  comoAdmin,
  children,
}: {
  inasistencia: Inasistencia;
  comoAdmin: boolean;
  children?: React.ReactNode;
}) {
  const cancelada = i.estado === "cancelada";
  const resuelta = i.estado === "justificada" || i.estado === "no_justificada";
  const dias = cantidadDias(i.desde, i.hasta);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="ina-titulo" tabIndex={-1} className="titulo">{comoAdmin && i.perfilNombre ? T.inasistenciasDe(i.perfilNombre) : T.tituloPestana}</h2>
        <ChipEstadoInasistencia estado={i.estado} />
      </div>

      <section aria-labelledby="ina-datos" className="panel">
        <h3 id="ina-datos" className="subtitulo">
          {T.datos}
        </h3>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-gris">{T.fechas}</dt>
            <dd>
              {rangoTexto(i.desde, i.hasta)} ({T.dias(dias)})
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gris">{T.motivo}</dt>
            <dd>{NOMBRE_MOTIVO[i.motivo]}</dd>
          </div>
          {i.comentario && (
            <div className="sm:col-span-2">
              <dt className="font-semibold text-gris">{T.comentario}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{i.comentario}</dd>
            </div>
          )}
          {i.cargadaPor !== i.perfilId && (
            <div>
              <dt className="font-semibold text-gris">{T.cargadaPor}</dt>
              <dd>{i.cargadaPorNombre}</dd>
            </div>
          )}
          {!cancelada && i.resueltaPorNombre && (
            <div>
              <dt className="font-semibold text-gris">{T.resueltaPor}</dt>
              <dd>{i.resueltaPorNombre}</dd>
            </div>
          )}
          {resuelta && i.motivoResolucion && (
            <div className="sm:col-span-2">
              <dt className="font-semibold text-gris">{T.motivoDecision}</dt>
              <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{i.motivoResolucion}</dd>
            </div>
          )}
        </dl>
      </section>

      <SeccionArchivos
        titulo={T.archivos}
        vacio={T.sinArchivos}
        rutaBase="/inasistencias/archivos"
        archivos={i.archivos}
      />

      {children}

      <SeccionHistorial eventos={i.eventos.map((e) => ({ ...e, titulo: NOMBRE_EVENTO[e.tipo] }))} />
    </div>
  );
}
