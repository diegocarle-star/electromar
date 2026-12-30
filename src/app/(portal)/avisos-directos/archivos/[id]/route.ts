import { type NextRequest } from "next/server";
import { getUsuarioActual } from "@/lib/auth";
import { BYTES_FIRMA, esIdAdjunto, esImagen, esMimeAdjunto, nombreDescargaSeguro, tipoPorFirma } from "@/lib/chat/adjuntos";
import { BUCKET_AVISOS_DIRECTOS, esRutaArchivoAviso } from "@/lib/avisos-directos/archivos";
import { createClient } from "@/lib/supabase/server";

// /avisos-directos/archivos/<id>: entrega un archivo (foto o PDF) de un aviso
// directo. Puede llevar DATOS DE SALUD.
//   - Sin sesión, el proxy manda al login. Con sesión, la fila se lee con la
//     sesión de quien pide: RLS solo la devuelve a las dos partes del aviso, y
//     Storage vuelve a controlar lo mismo (nunca service_role).
//   - Ante cualquier rechazo o error, 404: no se confirma que exista.
//   - Revalida la firma de bytes; sin caché; nunca loguea nombres ni rutas.
const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const noEncontrado = () =>
  new Response("No encontramos ese archivo.", {
    status: 404,
    headers: { ...SIN_CACHE, "Content-Type": "text/plain; charset=utf-8" },
  });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const descargar = request.nextUrl.searchParams.get("descargar") === "1";

  const usuario = await getUsuarioActual();
  if (!usuario.activo || usuario.esExterno || usuario.debeCambiarClave || !esIdAdjunto(id)) return noEncontrado();

  const supabase = await createClient();
  const { data: archivo, error: errorArchivo } = await supabase
    .from("avisos_directos_archivos")
    .select("ruta, nombre, mime")
    .eq("id", id)
    .maybeSingle();
  if (errorArchivo || !archivo) return noEncontrado();
  const { ruta, nombre, mime } = archivo as Record<string, unknown>;
  if (!esRutaArchivoAviso(ruta) || typeof nombre !== "string" || !esMimeAdjunto(mime)) return noEncontrado();

  const { data: blob, error } = await supabase.storage.from(BUCKET_AVISOS_DIRECTOS).download(ruta);
  if (error || !blob) return noEncontrado();

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (tipoPorFirma(bytes.subarray(0, BYTES_FIRMA)) !== mime) return noEncontrado();

  const disposicion = `${descargar ? "attachment" : "inline"}; filename="${nombreDescargaSeguro(nombre)}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
  return new Response(bytes, {
    headers: {
      ...SIN_CACHE,
      "Content-Type": mime,
      "Content-Length": String(bytes.length),
      "Content-Disposition": disposicion,
      ...(esImagen(mime)
        ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" }
        : {}),
    },
  });
}
