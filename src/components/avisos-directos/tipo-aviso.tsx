import { Icono, type NombreIconoMarco } from "@/components/marco/icono";
import { NOMBRE_TIPO } from "@/lib/avisos-directos/textos";
import type { TipoAviso } from "@/lib/avisos-directos/tipos";

const ICONO: Record<TipoAviso, NombreIconoMarco> = { avance: "avance", alerta: "alerta", decision: "balanza" };

// El color de cada tipo sale de su clase (globals.css); siempre va con ícono y nombre.
export const CLASE_TIPO: Record<TipoAviso, string> = { avance: "avd-avance", alerta: "avd-alerta", decision: "avd-decision" };

export function IconoTipo({ tipo }: { tipo: TipoAviso }) {
  return (
    <span className={`avd-icono ${CLASE_TIPO[tipo]}`}>
      <Icono nombre={ICONO[tipo]} />
    </span>
  );
}

export function ChipTipo({ tipo }: { tipo: TipoAviso }) {
  return (
    <span className={`avd-tipo ${CLASE_TIPO[tipo]}`}>
      <Icono nombre={ICONO[tipo]} />
      {NOMBRE_TIPO[tipo]}
    </span>
  );
}
