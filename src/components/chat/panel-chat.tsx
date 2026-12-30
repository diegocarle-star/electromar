"use client";

import { useOptimistic, type ReactNode } from "react";
import type { EnviarMensaje, MensajeChat, TipoChat } from "@/lib/chat/tipos";
import { CajaMensaje } from "@/components/chat/caja-mensaje";
import { Conversacion } from "@/components/chat/conversacion";
import { EscuchaChat } from "@/components/chat/escucha-chat";

// El cuerpo de un chat: los mensajes con scroll propio, un aviso opcional y la
// caja fija abajo. Junta lo que comparten Consultas y Tareas, y es el dueño
// del estado optimista (el mensaje "Enviando…" lo ven la caja, que lo
// dispara, y la conversación, que lo dibuja).
//
// El servidor ya decidió de qué lado va cada mensaje y si va "Visto".
export function PanelChat({
  mensajes,
  conVisto,
  conversacion,
  usuarioId,
  esAdmin,
  canalExternoId,
  enviar,
  aviso,
  pie,
  soloLectura = false,
}: {
  mensajes: MensajeChat[];
  conVisto: boolean;
  conversacion: { tipo: TipoChat; id: number };
  usuarioId: string;
  esAdmin: boolean;
  canalExternoId?: number;
  enviar: EnviarMensaje;
  aviso: string;
  pie?: ReactNode; // arriba de la caja (por ejemplo, "esta consulta está resuelta")
  soloLectura?: boolean; // sin caja para escribir (por ejemplo, una tarea anulada)
}) {
  const [visibles, agregarPendiente] = useOptimistic(mensajes, (actuales, pendiente: MensajeChat) => [
    ...actuales,
    pendiente,
  ]);

  const alEnviar = (texto: string, adjunto?: { nombre: string; mime: string }) =>
    agregarPendiente({
      id: `pendiente-${mensajes.length}`,
      texto,
      creadoEn: new Date().toISOString(),
      propio: true,
      autor: null,
      autorClave: usuarioId,
      pendiente: true,
      // Con archivo: se ve el nombre y "Subiendo…" hasta que el servidor confirme.
      ...(adjunto ? { adjunto: { id: "", nombre: adjunto.nombre, mime: adjunto.mime, bytes: 0 }, subiendo: true } : {}),
    });

  return (
    <>
      <EscuchaChat
        usuarioId={usuarioId}
        esAdmin={esAdmin}
        conversacion={conversacion}
        canalExternoId={canalExternoId}
      />
      <Conversacion mensajes={visibles} conVisto={conVisto} />
      {pie && <div className="shrink-0 px-3 sm:px-4">{pie}</div>}
      {!soloLectura && <CajaMensaje enviar={enviar} alEnviar={alEnviar} aviso={aviso} chat={conversacion} />}
    </>
  );
}
