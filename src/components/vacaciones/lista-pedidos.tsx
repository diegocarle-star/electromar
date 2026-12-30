import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { PedidoVacaciones } from "@/lib/vacaciones/tipos";
import { CancelarDeOtro } from "./acciones-pedido";
import { TarjetaPedido } from "./tarjeta-pedido";

// Pedidos vistos por un administrador (historial y ficha). Sobre lo propio no hay
// botones; rechazar y aprobar se hacen en Pendientes.
export function PedidosAdmin({
  pedidos,
  adminId,
  conNombre = false,
  vacio,
}: {
  pedidos: readonly PedidoVacaciones[];
  adminId: string;
  conNombre?: boolean;
  vacio: string;
}) {
  if (pedidos.length === 0) return <p className="panel text-sm text-gris">{vacio}</p>;
  return (
    <ul className="space-y-3">
      {pedidos.map((p) => {
        const activo = p.estado === "pendiente" || p.estado === "aprobada";
        return (
          <li key={p.id}>
            <TarjetaPedido pedido={p} conNombre={conNombre}>
              {activo && (p.perfilId === adminId ? <p className="font-semibold">{T.loResuelveOtro}</p> : <CancelarDeOtro id={p.id} persona={p.perfilNombre} />)}
            </TarjetaPedido>
          </li>
        );
      })}
    </ul>
  );
}
