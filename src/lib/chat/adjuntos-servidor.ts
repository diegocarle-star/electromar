import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AdjuntoChat, TipoChat } from "@/lib/chat/tipos";

// Los adjuntos de un chat (F4 de Baltazar), por id de mensaje. Con la sesión
// de quien mira: RLS solo devuelve los de un chat que ve. Si falla, el chat se
// muestra igual, sin los adjuntos (y queda el código en el registro).
// Nunca se loguean nombres de archivo.
export async function adjuntosDeChat(tipo: TipoChat, chatId: number): Promise<Map<number, AdjuntoChat>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("mensaje_adjuntos")
    .select("id, mensaje_id, nombre, mime, bytes")
    .eq("tipo", tipo)
    .eq("chat_id", chatId)
    .limit(1000);
  if (error) {
    console.error("adjuntosDeChat:", tipo, chatId, error.code ?? "sin código");
    return new Map();
  }
  return new Map(
    (data ?? []).map((a) => [
      Number(a.mensaje_id),
      { id: a.id as string, nombre: a.nombre as string, mime: a.mime as string, bytes: Number(a.bytes) },
    ]),
  );
}
