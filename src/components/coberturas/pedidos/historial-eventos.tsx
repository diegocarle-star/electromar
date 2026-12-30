import { NOMBRE_ESTADO_PEDIDO, NOMBRE_EVENTO_PEDIDO } from "@/lib/coberturas/estados";
import type { EventoPedidoDetalle } from "@/lib/coberturas-pedidos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

export function HistorialEventos({ eventos }: { eventos: EventoPedidoDetalle[] }) {
  return (
    <section aria-labelledby="ped-eventos" className="panel space-y-3">
      <h3 id="ped-eventos" className="subtitulo">
        {TEXTOS_PEDIDOS.historialEventos} ({eventos.length})
      </h3>
      {eventos.length === 0 ? (
        <p className="text-sm text-gris">Sin movimientos registrados.</p>
      ) : (
        <ul className="divide-y divide-linea-suave text-sm">
          {eventos.map((ev) => (
            <li key={ev.id} className="py-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-oscuro">
                  {NOMBRE_EVENTO_PEDIDO[ev.tipo]}
                  {ev.estadoAnterior && ev.estadoNuevo && ev.estadoAnterior !== ev.estadoNuevo
                    ? ` · ${NOMBRE_ESTADO_PEDIDO[ev.estadoAnterior]} → ${NOMBRE_ESTADO_PEDIDO[ev.estadoNuevo]}`
                    : ev.estadoNuevo
                      ? ` · ${NOMBRE_ESTADO_PEDIDO[ev.estadoNuevo]}`
                      : ""}
                </span>
                <span className="text-xs text-gris">
                  {formatoFechaHoraAR(ev.creadoEn)}
                  {ev.autorNombre ? ` · ${ev.autorNombre}` : ""}
                </span>
              </div>
              {ev.detalle && <p className="mt-1 text-gris [overflow-wrap:anywhere]">{ev.detalle}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
