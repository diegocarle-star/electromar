import { ESTADO_ETIQUETA, TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { EstadoHoraExtra } from "@/lib/horas-extra/tipos";

const CLASE_ESTADO: Record<EstadoHoraExtra, string> = {
  pendiente: "bg-rosa-suave text-bordo border border-borde-atencion",
  aprobada: "bg-rosa text-bordo border border-borde-atencion",
  rendida: "bg-tinte-ok text-ok border border-borde-ok",
  rechazada: "bg-tinte-rojo text-error border border-borde-error",
  anulada: "bg-tinte-rojo text-error border border-borde-error",
  cancelada: "bg-tinte-neutro text-gris border border-linea",
};

export function ChipEstadoHoraExtra({ estado }: { estado: EstadoHoraExtra }) {
  return (
    <span className={`inline-flex h-[22px] items-center rounded-[11px] px-2.5 text-xs font-semibold ${CLASE_ESTADO[estado]}`}>
      {ESTADO_ETIQUETA[estado]}
    </span>
  );
}

export function ChipRetroactiva() {
  return (
    <span className="inline-flex h-[22px] items-center rounded-[11px] border border-borde-atencion bg-rosa-suave px-2 text-xs font-semibold text-bordo">
      {TEXTOS_HORAS_EXTRA.retroactivaEtiqueta}
    </span>
  );
}

export function ChipCruzaMedianoche() {
  return (
    <span className="inline-flex h-[22px] items-center rounded-[11px] border border-linea bg-superficie-2 px-2 text-xs font-semibold text-gris">
      {TEXTOS_HORAS_EXTRA.cruceMedianoche}
    </span>
  );
}
