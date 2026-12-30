import { estadoVisible } from "@/lib/avisos-directos/estado";
import { NOMBRE_ESTADO_VISIBLE } from "@/lib/avisos-directos/textos";
import type { EstadoAviso, EstadoVisible } from "@/lib/avisos-directos/tipos";

const CLASE: Record<EstadoVisible, string> = {
  sin_ver: "etiqueta-atencion",
  visto: "etiqueta-neutro",
  espera_decision: "etiqueta-atencion",
  aprobado: "etiqueta-ok",
  rechazado: "etiqueta-error",
  anulado: "etiqueta-suave",
};

export function ChipEstadoAviso(props: { estado: EstadoAviso; pideDecision: boolean; vistoEn: string | null }) {
  const estado = estadoVisible(props);
  return <span className={`etiqueta ${CLASE[estado]}`}>{NOMBRE_ESTADO_VISIBLE[estado]}</span>;
}
