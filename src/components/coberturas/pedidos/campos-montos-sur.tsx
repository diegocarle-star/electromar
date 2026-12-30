import type { ItemPedidoDetalle } from "@/lib/coberturas-pedidos";

export function CamposMontosSur({
  prefijoId,
  titulo,
  ayuda,
  items,
  valores,
  alCambiar,
}: {
  prefijoId: string;
  titulo: string;
  ayuda?: string;
  items: ItemPedidoDetalle[];
  valores: Record<number, string>;
  alCambiar: (itemId: number, valor: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-2 border-t border-linea-suave pt-3">
      <p className="text-xs font-semibold text-gris">{titulo}</p>
      {ayuda && <p className="text-xs text-gris">{ayuda}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((it) => (
          <div key={it.id}>
            <label htmlFor={`${prefijoId}-${it.id}`} className="mb-1 block text-xs font-semibold">
              {it.descripcion}
            </label>
            <input
              id={`${prefijoId}-${it.id}`}
              className="campo"
              inputMode="decimal"
              value={valores[it.id] ?? ""}
              onChange={(e) => alCambiar(it.id, e.target.value)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
