import { NOMBRE_TIPO_OFERTA } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";
import type { ItemReparto } from "@/lib/coberturas/reparto";

// Las ofertas con precio de un medicamento, para elegir una al repartir.
export function RepartoMedicamento({
  nombre,
  item,
  elegida,
  alElegir,
}: {
  nombre: string;
  item: ItemReparto;
  elegida: number | undefined;
  alElegir: (cotizacionId: number) => void;
}) {
  return (
    <fieldset className="min-w-0 border-t border-linea-suave pt-3">
      <legend className="float-left mb-1 w-full text-sm font-semibold [overflow-wrap:anywhere]">{nombre}</legend>
      <div className="clear-both">
        {item.ofertas.length === 0 && <p className="text-sm text-gris">{TEXTOS_PEDIDOS.repartoSinPrecios}</p>}
        {item.ofertas.map((o) => (
          <label key={o.cotizacionId} className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="radio"
              name={`rep-${item.itemId}`}
              className="h-4 w-4 shrink-0 accent-oscuro"
              checked={elegida === o.cotizacionId}
              onChange={() => alElegir(o.cotizacionId)}
            />
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="[overflow-wrap:anywhere]">{o.drogueriaNombre}</span>
              {o.tipoOferta === "alternativo" && <span className="text-xs text-gris">{NOMBRE_TIPO_OFERTA.alternativo}</span>}
              <span className="whitespace-nowrap font-semibold">{formatoMoneda(o.importe)}</span>
              {o.importe === item.masBarata?.importe && (
                <span className="inline-flex h-[22px] items-center rounded-[11px] border border-borde-ok bg-tinte-ok px-2 text-xs font-semibold text-ok">
                  {TEXTOS_PEDIDOS.repartoMasBarata}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
