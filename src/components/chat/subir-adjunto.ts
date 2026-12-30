import { createClientNavegador } from "@/lib/supabase/navegador";
import { BYTES_FIRMA, nombreSeguro, rutaAdjunto, validarAdjunto, type ExtensionAdjunto, type MimeAdjunto } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido, TipoChat } from "@/lib/chat/tipos";

// Ayudas del navegador para los adjuntos del chat (F4 de Baltazar).

export type ArchivoElegido = {
  archivo: File;
  nombre: string;
  mime: MimeAdjunto;
  extension: ExtensionAdjunto;
  vistaPrevia: string | null; // URL "blob:" de una foto (la CSP ya permite blob: en img-src)
};

// Revisa el archivo elegido mirando sus primeros bytes (sin cargarlo entero).
export async function elegirArchivo(archivo: File): Promise<{ ok: true; elegido: ArchivoElegido } | { ok: false; error: string }> {
  const inicio = new Uint8Array(await archivo.slice(0, BYTES_FIRMA).arrayBuffer());
  const v = validarAdjunto(archivo.size, inicio, archivo.type);
  if (!v.ok) return v;
  return {
    ok: true,
    elegido: {
      archivo,
      nombre: nombreSeguro(archivo.name, v.extension),
      mime: v.mime,
      extension: v.extension,
      vistaPrevia: v.mime.startsWith("image/") ? URL.createObjectURL(archivo) : null,
    },
  };
}

// Sube el archivo a Storage con la sesión de quien escribe. La ruta lleva un
// uuid nuevo: nunca pisa otro archivo (upsert: false).
export async function subirAdjunto(elegido: ArchivoElegido, chat: { tipo: TipoChat; id: number }): Promise<AdjuntoSubido | null> {
  const ruta = rutaAdjunto(chat.tipo, chat.id, crypto.randomUUID(), elegido.extension);
  const { error } = await createClientNavegador()
    .storage.from("chats")
    .upload(ruta, elegido.archivo, { contentType: elegido.mime, upsert: false, cacheControl: "0" });
  if (error) return null;
  return { ruta, nombre: elegido.nombre, mime: elegido.mime };
}
