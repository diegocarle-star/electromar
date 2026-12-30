// Estado en pantalla y botones de cada aviso. Funciones puras. Las condiciones
// son las mismas que exigen las RPC (la base es la que manda).
import type { EstadoAviso, EstadoVisible, RolAviso } from "./tipos";

type Avance = { estado: EstadoAviso; pideDecision: boolean; vistoEn: string | null };

// "Espera decisión" solo si ya lo vio: antes es "Sin ver".
export function estadoVisible({ estado, pideDecision, vistoEn }: Avance): EstadoVisible {
  if (estado !== "enviado") return estado;
  if (!vistoEn) return "sin_ver";
  return pideDecision ? "espera_decision" : "visto";
}

export function accionesPosibles(
  { estado, pideDecision, vistoEn }: Avance,
  miRol: RolAviso,
): { confirmar: boolean; decidir: boolean; responder: boolean; anular: boolean } {
  const recibo = miRol === "destinatario";
  const sinCerrar = estado === "enviado";
  const vivo = estado !== "anulado";
  return {
    confirmar: recibo && vivo && !vistoEn,
    decidir: recibo && sinCerrar && pideDecision,
    responder: vivo,
    anular: !recibo && sinCerrar,
  };
}
