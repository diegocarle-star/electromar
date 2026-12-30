import {
  CLASE_ESTADO_PEDIDO,
  NOMBRE_ESTADO_PEDIDO,
  NOMBRE_ESTADO_SUR,
  type ClaseEstadoPedido,
  type EstadoPedido,
  type EstadoSurPedido,
} from "@/lib/coberturas/estados";

const ESTILOS: Record<ClaseEstadoPedido, string> = {
  verde: "border-borde-ok bg-tinte-ok text-ok",
  amarillo: "border-borde-atencion bg-rosa-suave text-bordo",
  rojo: "border-borde-error bg-tinte-rojo text-error",
  gris: "border-linea bg-tinte-neutro text-gris",
};

const SIGNO_ESTADO: Record<EstadoPedido, string> = {
  recibida: "•",
  en_cotizacion: "!",
  en_autorizacion: "?",
  adjudicado: "✓",
  disponible: "✓",
  dispensado: "✓",
  anulado: "✕",
};

const ESTILO_SUR: Record<EstadoSurPedido, { clase: string; signo: string }> = {
  no_aplica: { clase: ESTILOS.gris, signo: "–" },
  pendiente: { clase: ESTILOS.amarillo, signo: "!" },
  presentado: { clase: ESTILOS.amarillo, signo: "•" },
  cobrado: { clase: ESTILOS.verde, signo: "✓" },
};

export function EtiquetaPedido({ estado }: { estado: EstadoPedido }) {
  const clase = ESTILOS[CLASE_ESTADO_PEDIDO[estado]];
  return (
    <span className={`inline-flex h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold whitespace-nowrap ${clase}`}>
      <span aria-hidden="true">{SIGNO_ESTADO[estado]}</span>
      {NOMBRE_ESTADO_PEDIDO[estado]}
    </span>
  );
}

export function EtiquetaSur({ estado }: { estado: EstadoSurPedido }) {
  const { clase, signo } = ESTILO_SUR[estado];
  return (
    <span className={`inline-flex h-[22px] items-center gap-1 rounded-[11px] border px-2 text-xs font-semibold whitespace-nowrap ${clase}`}>
      <span aria-hidden="true">{signo}</span>
      {NOMBRE_ESTADO_SUR[estado]}
    </span>
  );
}
