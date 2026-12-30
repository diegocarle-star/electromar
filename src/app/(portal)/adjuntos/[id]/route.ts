import { type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual } from "@/lib/auth";
import { BYTES_FIRMA, esIdAdjunto, esImagen, nombreDescargaSeguro, tipoPorFirma } from "@/lib/chat/adjuntos";

// /adjuntos/<id>: entrega la foto o el PDF de un mensaje (F4 de Baltazar).
//   - Sin extensión en la URL, así pasa por el proxy (que renueva la sesión).
//   - Todo con la SESIÓN de quien lo pide: si RLS no le deja leer el adjunto,
//     o las políticas de Storage no le dejan bajar el archivo, 404 (y no 403,
//     para no confirmar que existe). Acá no hay clave maestra.
//   - Antes de entregar se vuelve a mirar la firma del archivo: tiene que
//     coincidir con el tipo guardado (si no, 404).
//   - Sin caché y con nosniff. Las imágenes se ven en el chat (img-src 'self');
//     los PDF se abren en otra pestaña. Con "?descargar=1", se descarga.
//   - Nunca se loguean nombres de archivo.

const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const noEncontrado = () =>
  new Response("No encontramos ese archivo.", {
    status: 404,
    headers: { ...SIN_CACHE, "Content-Type": "text/plain; charset=utf-8" },
  });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const descargar = request.nextUrl.searchParams.get("descargar") === "1";

  // Sin sesión, getUsuarioActual() manda al login.
  const usuario = await getUsuarioActual();
  if (!usuario.activo || (usuario.esExterno && !usuario.externoActivo) || usuario.debeCambiarClave || !esIdAdjunto(id)) {
    return noEncontrado();
  }

  // 1) ¿Existe y lo puedo ver? Lo decide RLS (puede_ver_chat).
  const supabase = await createClient();
  const { data: adjunto } = await supabase
    .from("mensaje_adjuntos")
    .select("ruta, mime, nombre")
    .eq("id", id)
    .maybeSingle();
  if (!adjunto) return noEncontrado();

  // 2) Bajarlo de Storage (segunda barrera: las políticas del bucket "chats").
  const { data: archivo, error } = await supabase.storage.from("chats").download(adjunto.ruta as string);
  if (error || !archivo) return noEncontrado();

  // 3) La firma tiene que ser la del tipo guardado.
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const mime = adjunto.mime as string;
  if (tipoPorFirma(bytes.subarray(0, BYTES_FIRMA)) !== mime) return noEncontrado();

  // 4) Entregar. El nombre va dos veces: uno solo con letras seguras y otro
  // completo (con tildes) codificado, como piden los navegadores.
  const nombre = adjunto.nombre as string;
  const disposicion = `${descargar ? "attachment" : "inline"}; filename="${nombreDescargaSeguro(nombre)}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
  return new Response(bytes, {
    headers: {
      ...SIN_CACHE,
      "Content-Type": mime,
      "Content-Length": String(bytes.length),
      "Content-Disposition": disposicion,
      // Una imagen abierta sola no puede correr nada.
      ...(esImagen(mime) ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" } : {}),
    },
  });
}
