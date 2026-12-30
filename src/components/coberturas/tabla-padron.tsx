import Link from "next/link";
import { EtiquetaEstado } from "@/components/coberturas/etiqueta-estado";
import { textoEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { formatoDni } from "@/lib/coberturas/formato";
import { textoVencimiento, type FilaPadron } from "@/lib/coberturas/padron";
import { NOMBRE_CIRCUITO, NOMBRE_PROGRAMA, TEXTOS } from "@/lib/coberturas/textos";

// Lista de afiliados (padrón y bandeja). Lleva el nombre visible: un
// confidencial aparece con su código y sin DNI. Nombre y DNI reales, solo en la ficha.
export function TablaPadron({ filas, titulo }: { filas: FilaPadron[]; titulo: string }) {
  return (
    <div className="tabla-contenedor tabla-tarjetas">
      <table role="table" className="w-full border-collapse text-left min-[900px]:min-w-[52rem]">
        <caption className="sr-only">{titulo}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">{TEXTOS.columnaAfiliado}</th>
            <th role="columnheader" scope="col">{TEXTOS.columnaDni}</th>
            <th role="columnheader" scope="col">{TEXTOS.columnaEnteEntidad}</th>
            <th role="columnheader" scope="col">{TEXTOS.columnaCircuito}</th>
            <th role="columnheader" scope="col">{TEXTOS.columnaProgramas}</th>
            <th role="columnheader" scope="col">{TEXTOS.columnaFormulario}</th>
            <th role="columnheader" scope="col" className="text-right">
              Acciones
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {filas.map((f) => (
            <tr key={f.id} role="row" className="align-top">
              <th role="rowheader" scope="row" className="order-1 font-semibold">
                <Link
                  href={`/coberturas/afiliados/${f.id}`}
                  className="text-bordo underline-offset-4 hover:underline [overflow-wrap:anywhere]"
                >
                  {f.nombre}
                </Link>
                {!f.activo && <span className="mt-1 block text-xs font-normal text-gris">{TEXTOS.dadoDeBaja}</span>}
              </th>
              <td role="cell" data-etiqueta={TEXTOS.columnaDni} className="order-3 celda-mitad text-sm whitespace-nowrap">{f.dni === null ? TEXTOS.dniOculto : formatoDni(f.dni)}</td>
              <td role="cell" data-etiqueta={TEXTOS.columnaEnteEntidad} className="order-4 celda-mitad text-sm">{textoEnteEntidad(f.ente, f.entidad) ?? <span className="text-gris">{TEXTOS.sinEnte}</span>}</td>
              <td role="cell" data-etiqueta={TEXTOS.columnaCircuito} className="order-5 celda-mitad text-sm">{NOMBRE_CIRCUITO[f.circuito]}</td>
              <td role="cell" data-etiqueta={TEXTOS.columnaProgramas} className="order-6 text-sm">
                {f.programas.length === 0 ? (
                  <span className="text-gris">{TEXTOS.sinProgramas}</span>
                ) : (
                  f.programas.map((p) => NOMBRE_PROGRAMA[p]).join(", ")
                )}
              </td>
              <td role="cell" data-etiqueta={TEXTOS.columnaFormulario} className="order-2">
                <EtiquetaEstado estado={f.estado} />
                <span className="mt-1 block text-xs text-gris">{textoVencimiento(f)}</span>
                {f.pendiente && <span className="mt-1 block text-xs font-semibold text-bordo">{TEXTOS.pendienteAutorizacion}</span>}
              </td>
              <td role="cell" className="order-7 text-right whitespace-nowrap">
                <Link
                  href={`/coberturas/afiliados/${f.id}/editar?volver=${encodeURIComponent("/coberturas")}`}
                  className="boton-sec chico"
                >
                  Editar
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
