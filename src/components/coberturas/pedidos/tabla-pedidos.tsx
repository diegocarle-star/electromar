import Link from "next/link";
import { BotonObservacionesPedido } from "@/components/coberturas/pedidos/boton-observaciones-pedido";
import { EtiquetaPedido, EtiquetaSur } from "@/components/coberturas/pedidos/etiqueta-pedido";
import { TEXTOS_CONTROL } from "@/lib/coberturas/control-droga-textos";
import { esPedidoSoloLectura } from "@/lib/coberturas/estados";
import { textoEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { fechaCorta, formatoDni } from "@/lib/coberturas/formato";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda, type FilaPedidoLista } from "@/lib/coberturas/pedidos-vista";
import { NOMBRE_CIRCUITO, TEXTOS } from "@/lib/coberturas/textos";

// Bandeja unificada de pedidos. Regla de privacidad: f.afiliadoNombre ya llega
// resuelto con su código para confidenciales y f.afiliadoDni llega en null.
export function TablaPedidos({ filas, titulo }: { filas: FilaPedidoLista[]; titulo: string }) {
  return (
    <div className="tabla-contenedor tabla-tarjetas">
      <table role="table" className="w-full border-collapse text-left min-[900px]:min-w-[60rem]">
        <caption className="sr-only">{titulo}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaNumero}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaRecepcion}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaAfiliado}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaCircuito}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaMedicacion}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaEstado}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaAdjudicacion}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.columnaSur}</th>
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.observacionesBtn}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {filas.map((f) => (
            <tr key={f.id} role="row" className="align-top">
              <th role="rowheader" scope="row" className="order-1 celda-mitad font-semibold max-[899px]:self-center whitespace-nowrap">
                <Link href={`/coberturas/pedidos/${f.id}`} className="text-bordo underline-offset-4 hover:underline">
                  #{f.numero}
                </Link>
                {f.importado && <span className="mt-1 block text-xs font-normal text-gris">Histórico</span>}
              </th>
              <td role="cell" data-etiqueta={TEXTOS_PEDIDOS.columnaRecepcion} className="order-5 celda-mitad text-sm whitespace-nowrap">{fechaCorta(f.fechaRecepcion)}</td>
              <td role="cell" className="order-3 text-sm">
                <Link
                  href={`/coberturas/afiliados/${f.afiliadoId}`}
                  className="font-semibold text-tinta underline-offset-4 hover:text-bordo hover:underline [overflow-wrap:anywhere]"
                >
                  {f.afiliadoNombre}
                </Link>
                <span className="mt-0.5 block text-xs text-gris">
                  {f.afiliadoDni === null ? TEXTOS.dniOculto : formatoDni(f.afiliadoDni)}
                  {textoEnteEntidad(f.ente, f.entidad) ? ` · ${textoEnteEntidad(f.ente, f.entidad)}` : ""}
                </span>
              </td>
              <td role="cell" data-etiqueta={TEXTOS_PEDIDOS.columnaCircuito} className="order-7 celda-mitad text-sm whitespace-nowrap">{NOMBRE_CIRCUITO[f.circuito]}</td>
              <td role="cell" data-etiqueta={TEXTOS_PEDIDOS.columnaMedicacion} className="order-4 text-sm [overflow-wrap:anywhere]">
                {f.resumenItems}
                {(f.itemsSinAutorizar ?? 0) > 0 && (
                  <span className="mt-1 block text-xs font-semibold text-error">
                    <span aria-hidden="true">! </span>
                    {TEXTOS_CONTROL.sinAutorizarMarca(f.itemsSinAutorizar ?? 0)}
                  </span>
                )}
              </td>
              <td role="cell" className="order-2 celda-mitad max-[899px]:self-center max-[899px]:text-right">
                <EtiquetaPedido estado={f.estado} />
                <span className="mt-1 block text-xs text-gris">
                  {f.cantidadCotizaciones === 0
                    ? TEXTOS_PEDIDOS.sinCotizacionesCorto
                    : TEXTOS_PEDIDOS.cotizacionesCantidad(f.cantidadCotizaciones)}
                </span>
              </td>
              <td role="cell" data-etiqueta={TEXTOS_PEDIDOS.columnaAdjudicacion} className="order-6 celda-mitad text-sm whitespace-nowrap">
                {f.drogueriaAdjudicada ? (
                  <>
                    {/* Repartido: una droguería por renglón, para no ensanchar la columna. */}
                    <span className="block whitespace-pre font-semibold">{f.drogueriaAdjudicada.replaceAll(" + ", " +\n")}</span>
                    <span className="block text-xs text-gris">{formatoMoneda(f.montoAdjudicado)}</span>
                  </>
                ) : (
                  <span className="text-gris">{TEXTOS_PEDIDOS.sinAdjudicar}</span>
                )}
              </td>
              <td role="cell" data-etiqueta={TEXTOS_PEDIDOS.columnaSur} className="order-8 celda-mitad text-sm whitespace-nowrap">
                <EtiquetaSur estado={f.surEstado} />
                {f.totalSur > 0 && <span className="mt-1 block text-xs text-gris">{formatoMoneda(f.totalSur)}</span>}
              </td>
              <td role="cell" className="order-9 whitespace-nowrap">
                <BotonObservacionesPedido
                  pedidoId={f.id}
                  numeroPedido={f.numero}
                  observacionesIniciales={f.observaciones}
                  soloLectura={esPedidoSoloLectura({ estado: f.estado, importado: f.importado })}
                  compacto
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
