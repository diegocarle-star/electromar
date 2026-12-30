// Adaptador puro de mensajes de Horas extra para el chat compartido. Sin "server-only".
import type { AdjuntoChat, MensajeChat } from "../chat/tipos";
import type { LadoChat } from "../chat/visto";

export type MensajeDeHoraExtra = {
  id: number;
  autorId: string | null;
  autorNombre: string | null;
  deAdmin: boolean;
  texto: string;
  creadoEn: string;
  adjunto?: AdjuntoChat;
};

const SIN_NOMBRE_ADMIN = "Administración";
const SIN_NOMBRE_EMPLEADO = "Usuario eliminado";

export function mensajesHoraExtraParaChat(
  mensajes: readonly MensajeDeHoraExtra[],
  lado: LadoChat,
  yoId: string,
): MensajeChat[] {
  return mensajes.map((m) => {
    const propio = m.deAdmin === (lado === "admin");
    const nombre = m.autorNombre || (m.deAdmin ? SIN_NOMBRE_ADMIN : SIN_NOMBRE_EMPLEADO);
    const conNombre = !propio || (lado === "admin" && m.autorId !== yoId);
    return {
      id: m.id,
      texto: m.texto,
      creadoEn: m.creadoEn,
      propio,
      autor: conNombre ? nombre : null,
      autorClave: m.autorId ?? (m.deAdmin ? "admin" : "empleado"),
      ...(m.adjunto ? { adjunto: m.adjunto } : {}),
    };
  });
}
