import type { CotizacionDetalle } from "@/lib/coberturas-pedidos";
import { NOMBRE_ESTADO_COTIZACION, NOMBRE_TIPO_OFERTA } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";

// Cotizaciones de un pedido. En el celular cada una es una tarjeta: droguería con sus
// etiquetas, importe, oferta y plazos, y la acción de editar (solo si `alEditar` no es null).
export function TablaCotizaciones({
  lista,
  mejorOfertaId,
  cotizacionesAdjudicadas,
  alEditar,
}: {
  lista: CotizacionDetalle[];
  mejorOfertaId: number | null;
  cotizacionesAdjudicadas: readonly number[];
  alEditar: ((cotizacion: CotizacionDetalle) => void) | null;
}) {
  return (
    <div className="tabla-contenedor tabla-tarjetas">
      <table role="table" className="w-full border-collapse text-left text-sm min-[900px]:min-w-[40rem]">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">{TEXTOS_PEDIDOS.drogueriaLabel}</th>
            <th role="columnheader" scope="col">Oferta</th>
            <th role="columnheader" scope="col">Importe</th>
            <th role="columnheader" scope="col">Plazos</th>
            <th role="columnheader" scope="col">
              <span className="sr-only">Acción</span>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {lista.map((c) => (
            <tr key={c.id} role="row" className="align-top">
              <th role="rowheader" scope="row" className="order-1 font-semibold">
                {c.drogueriaNombre}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {mejorOfertaId === c.id && (
                    <span className="inline-flex h-[22px] items-center rounded-[11px] border border-borde-ok bg-tinte-ok px-2 text-xs font-semibold text-ok">
                      {TEXTOS_PEDIDOS.mejorOferta}
                    </span>
                  )}
                  {cotizacionesAdjudicadas.includes(c.id) && (
                    <span className="etiqueta-nuevo border border-borde-atencion">{TEXTOS_PEDIDOS.adjudicadaEtiqueta}</span>
                  )}
                </div>
              </th>
              <td role="cell" data-etiqueta="Oferta" className="order-3">
                {NOMBRE_ESTADO_COTIZACION[c.estado]} · {NOMBRE_TIPO_OFERTA[c.tipoOferta]}
                {c.observaciones && <span className="mt-1 block text-xs text-gris [overflow-wrap:anywhere]">{c.observaciones}</span>}
              </td>
              <td role="cell" data-etiqueta="Importe" className="order-2 whitespace-nowrap text-base font-semibold min-[900px]:text-sm">
                {formatoMoneda(c.importe)}
              </td>
              <td role="cell" data-etiqueta="Plazos" className="order-4 text-xs text-gris">
                {c.plazoEntrega ? `Entrega: ${c.plazoEntrega}` : ""}
                {c.plazoEntrega && c.plazoPago ? " · " : ""}
                {c.plazoPago ? `Pago: ${c.plazoPago}` : ""}
              </td>
              <td role="cell" className="order-5 text-right">
                {alEditar && (
                  <button type="button" className="boton-sec chico" onClick={() => alEditar(c)}>
                    Editar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
