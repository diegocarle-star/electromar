import { NOMBRE_ESTADO_PEDIDO } from "@/lib/vacaciones/textos";
import type { EstadoPedido } from "@/lib/vacaciones/tipos";

const CLASE: Record<EstadoPedido, string> = {
  pendiente: "bg-rosa-suave text-bordo border border-borde-atencion",
  aprobada: "bg-tinte-ok text-ok border border-borde-ok",
  rechazada: "bg-tinte-rojo text-error border border-borde-error",
  cancelada: "bg-tinte-neutro text-gris border border-linea",
};

export function ChipEstadoPedido({ estado }: { estado: EstadoPedido }) {
  return (
    <span className={`inline-flex h-[22px] items-center rounded-[11px] px-2.5 text-xs font-semibold ${CLASE[estado]}`}>
      {NOMBRE_ESTADO_PEDIDO[estado]}
    </span>
  );
}
