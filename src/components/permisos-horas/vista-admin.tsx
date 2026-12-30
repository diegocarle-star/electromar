import Link from "next/link";
import { NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { comprobantePedidoPendiente, cuandoPermiso, duracionTexto } from "@/lib/permisos-horas/formato";
import type { FilaRegistroPermisos } from "@/lib/permisos-horas/registro";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import type { PermisoHoras } from "@/lib/permisos-horas/tipos";
import { ChipEstadoPermiso } from "./estado-chip";

// Sí / Pedido / No, como el certificado de los avisos.
function textoComprobante(p: PermisoHoras): string {
  if (comprobantePedidoPendiente(p)) return TI.certPedido;
  return p.archivos.length > 0 ? TI.certSi : TI.certNo;
}

export function TablaPermisos({ lista, conFiltros }: { lista: readonly PermisoHoras[]; conFiltros: boolean }) {
  if (lista.length === 0) {
    return <p className="panel text-sm text-gris">{conFiltros ? T.sinResultados : T.sinPermisosAdmin}</p>;
  }
  return (
    <div className="tabla-contenedor">
      <table className="min-w-[44rem] w-full text-left text-sm">
        <caption className="sr-only">{T.captionLista}</caption>
        <thead>
          <tr>
            <th scope="col">{TI.persona}</th>
            <th scope="col">{T.horario}</th>
            <th scope="col">{TI.motivo}</th>
            <th scope="col">{TI.estado}</th>
            <th scope="col">{T.comprobante}</th>
            <th scope="col">
              <span className="sr-only">{TI.ariaAcciones}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => {
            const nombre = p.perfilNombre ?? TI.sinNombre;
            const cuando = cuandoPermiso(p.fecha, p.desde, p.hasta);
            return (
              <tr key={p.id}>
                <th scope="row" className="font-semibold">
                  {nombre}
                </th>
                <td>{cuando}</td>
                <td>{NOMBRE_MOTIVO[p.motivo]}</td>
                <td>
                  <ChipEstadoPermiso estado={p.estado} />
                </td>
                <td>{textoComprobante(p)}</td>
                <td>
                  <Link
                    href={`/admin/inasistencias/permiso/${p.id}`}
                    className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                    aria-label={T.verDetalleDe(nombre, cuando)}
                  >
                    {TI.verDetalle}
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TablaRegistroPermisos({ filas }: { filas: readonly FilaRegistroPermisos[] }) {
  if (filas.length === 0) return <p className="panel text-sm text-gris">{T.sinRegistro}</p>;
  return (
    <div className="tabla-contenedor">
      <table className="min-w-[36rem] w-full text-left text-sm">
        <caption className="sr-only">{T.captionRegistro}</caption>
        <thead>
          <tr>
            <th scope="col">{TI.persona}</th>
            <th scope="col">{T.colAprobados}</th>
            <th scope="col">{T.colHoras}</th>
            <th scope="col">{T.colPendientes}</th>
            <th scope="col">{T.colRechazados}</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.perfilId}>
              <th scope="row" className="font-semibold">
                {f.nombre}
              </th>
              <td className="tabular-nums">{f.aprobados}</td>
              <td className="font-semibold tabular-nums">{duracionTexto(f.minutos)}</td>
              <td className="tabular-nums">{f.pendientes}</td>
              <td className="tabular-nums">{f.rechazados}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
