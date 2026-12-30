import Link from "next/link";
import { NOMBRE_ESTADO, NOMBRE_MOTIVO, TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { ESTADOS_INASISTENCIA, type EstadoInasistencia, type Inasistencia } from "@/lib/inasistencias/tipos";
import type { FilaRegistro } from "@/lib/inasistencias/registro";
import { certificadoPendiente } from "./detalle";
import { ChipEstadoInasistencia } from "./estado-chip";
import { cantidadDias, rangoTexto } from "./formato";

type Opcion = { valor: string; etiqueta: string };

// Filtros por URL (formulario GET, como en Tareas): persona, estado y mes.
export function FiltrosInasistencias({
  personas,
  meses,
  persona,
  estado,
  mes,
}: {
  personas: readonly { id: string; nombre: string; activo: boolean }[];
  meses: readonly Opcion[];
  persona?: string;
  estado?: EstadoInasistencia;
  mes?: string;
}) {
  return (
    <form method="get" action="/admin/inasistencias" className="flex flex-wrap items-end gap-3" aria-label={T.ariaFiltrar}>
      <div>
        <label htmlFor="ina-f-persona" className="mb-1.5 block text-sm font-semibold">
          {T.persona}
        </label>
        <select id="ina-f-persona" name="persona" className="campo min-h-11 w-56" defaultValue={persona ?? ""}>
          <option value="">{T.todas}</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
              {p.activo ? "" : " (inactiva)"}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ina-f-estado" className="mb-1.5 block text-sm font-semibold">
          {T.estado}
        </label>
        <select id="ina-f-estado" name="estado" className="campo min-h-11 w-44" defaultValue={estado ?? ""}>
          <option value="">{T.todos}</option>
          {ESTADOS_INASISTENCIA.map((e) => (
            <option key={e} value={e}>
              {NOMBRE_ESTADO[e]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="ina-f-mes" className="mb-1.5 block text-sm font-semibold">
          {T.mes}
        </label>
        <select id="ina-f-mes" name="mes" className="campo min-h-11 w-48" defaultValue={mes ?? ""}>
          <option value="">{T.todos}</option>
          {meses.map((m) => (
            <option key={m.valor} value={m.valor}>
              {m.etiqueta}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className="boton-sec min-h-11">
        {T.filtrar}
      </button>
      {(persona || estado || mes) && (
        <Link href="/admin/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          {T.limpiarFiltros}
        </Link>
      )}
    </form>
  );
}

// Sí / Pedido / No. En una cancelada no se muestra "Pedido" aunque la fila lo tenga.
function textoCertificado(i: Inasistencia): string {
  if (i.archivos.length > 0) return T.certSi;
  return certificadoPendiente(i) ? T.certPedido : T.certNo;
}

export function TablaInasistencias({ lista, conFiltros }: { lista: readonly Inasistencia[]; conFiltros: boolean }) {
  if (lista.length === 0) {
    return <p className="panel text-sm text-gris">{conFiltros ? T.sinResultados : T.sinAvisosAdmin}</p>;
  }
  return (
    <div className="tabla-contenedor">
      <table className="min-w-[44rem] w-full text-left text-sm">
        <caption className="sr-only">{T.captionLista}</caption>
        <thead>
          <tr>
            <th scope="col">{T.persona}</th>
            <th scope="col">{T.fechas}</th>
            <th scope="col">{T.motivo}</th>
            <th scope="col">{T.estado}</th>
            <th scope="col">{T.certificado}</th>
            <th scope="col">
              <span className="sr-only">{T.ariaAcciones}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {lista.map((i) => (
            <tr key={i.id}>
              <th scope="row" className="font-semibold">
                {i.perfilNombre ?? T.sinNombre}
              </th>
              <td>
                {rangoTexto(i.desde, i.hasta)} <span className="text-gris">({T.dias(cantidadDias(i.desde, i.hasta))})</span>
              </td>
              <td>{NOMBRE_MOTIVO[i.motivo]}</td>
              <td>
                <ChipEstadoInasistencia estado={i.estado} />
              </td>
              <td>{textoCertificado(i)}</td>
              <td>
                <Link
                  href={`/admin/inasistencias/${i.id}`}
                  className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                  aria-label={T.verDetalleDe(i.perfilNombre ?? T.sinNombre, rangoTexto(i.desde, i.hasta))}
                >
                  {T.verDetalle}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TablaRegistro({ filas }: { filas: readonly FilaRegistro[] }) {
  if (filas.length === 0) return <p className="panel text-sm text-gris">{T.sinRegistro}</p>;
  return (
    <div className="tabla-contenedor">
      <table className="min-w-[36rem] w-full text-left text-sm">
        <caption className="sr-only">{T.captionRegistro}</caption>
        <thead>
          <tr>
            <th scope="col">{T.persona}</th>
            <th scope="col">{T.colAvisados}</th>
            <th scope="col">{T.colJustificados}</th>
            <th scope="col">{T.colNoJustificados}</th>
            <th scope="col">{T.colTotal}</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.perfilId}>
              <th scope="row" className="font-semibold">
                {f.nombre}
              </th>
              <td className="tabular-nums">{f.avisados}</td>
              <td className="tabular-nums">{f.justificados}</td>
              <td className="tabular-nums">{f.noJustificados}</td>
              <td className="font-semibold tabular-nums">{f.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
