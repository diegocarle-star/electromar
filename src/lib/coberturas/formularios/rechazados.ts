// Los afiliados cuyo último formulario fue rechazado y esperan una corrección,
// para que no queden olvidados. Función pura, sin nombres ni datos de salud.
import type { EstadoSolicitud } from "./tipos";

export type SolicitudResumen = { id: number; afiliado_id: number; estado: EstadoSolicitud; decidido_en: string | null };
export type RechazadoSinCorregir = { afiliadoId: number; solicitudId: number; decididoEn: string | null };

// De cada afiliado cuenta su última solicitud que no se canceló: si es un
// rechazo, todavía no se corrigió. Los más viejos primero (los más olvidados).
export function rechazadosSinCorregir(solicitudes: readonly SolicitudResumen[]): RechazadoSinCorregir[] {
  const ultima = new Map<number, SolicitudResumen>();
  for (const s of solicitudes) {
    if (s.estado === "cancelado") continue;
    const previa = ultima.get(s.afiliado_id);
    if (!previa || s.id > previa.id) ultima.set(s.afiliado_id, s);
  }
  return [...ultima.values()]
    .filter((s) => s.estado === "rechazado")
    .map((s) => ({ afiliadoId: s.afiliado_id, solicitudId: s.id, decididoEn: s.decidido_en }))
    .sort((a, b) => (a.decididoEn ?? "").localeCompare(b.decididoEn ?? "") || a.solicitudId - b.solicitudId);
}

export const textoRechazadosSinCorregir = (n: number) =>
  n === 1 ? "1 formulario rechazado espera corrección" : `${n} formularios rechazados esperan corrección`;
