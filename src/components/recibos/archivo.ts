import { createClientNavegador } from "@/lib/supabase/navegador";
import { limpiarNombreArchivo, validarPdf } from "@/lib/recibos/formato";

// Ayudas del navegador para la carga de recibos.

// Lee los primeros bytes del archivo (para comprobar que de verdad es un PDF)
// sin cargarlo entero en memoria.
export async function validarArchivo(archivo: File): Promise<string | null> {
  const inicio = new Uint8Array(await archivo.slice(0, 8).arrayBuffer());
  return validarPdf(archivo.name, archivo.size, inicio);
}

// Sube el PDF directo a Storage, con la sesión de quien está usando el
// portal. Devuelve un mensaje de error o null si salió bien.
// upsert: false = si ya existe un archivo con esa ruta, falla en vez de pisarlo.
export async function subirAStorage(ruta: string, archivo: File): Promise<string | null> {
  const supabase = createClientNavegador();
  const { error } = await supabase.storage
    .from("recibos")
    .upload(ruta, archivo, { contentType: "application/pdf", upsert: false, cacheControl: "0" });
  if (!error) return null;
  return /size|large|exceed/i.test(error.message)
    ? "Storage lo rechazó por tamaño (máximo 4 MB)."
    : "No se pudo subir el archivo. Revisá la conexión y probá de nuevo.";
}

// Si la base no aceptó el recibo, se borra el archivo recién subido para no
// dejarlo huérfano. Si falla, no pasa nada grave: sin recibo, nadie lo ve.
export async function descartarDeStorage(ruta: string): Promise<void> {
  try {
    await createClientNavegador().storage.from("recibos").remove([ruta]);
  } catch {
    // sin registro: no hay nada útil que mostrar
  }
}

export const nombreVisible = (archivo: File) => limpiarNombreArchivo(archivo.name);

export function tamanoLegible(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
