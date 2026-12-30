import { type NextRequest } from "next/server";
import { getUsuarioActual, puedeGestionarCoberturas } from "@/lib/auth";
import {
  BUCKET_COBERTURAS,
  BYTES_FIRMA,
  esIdAdjunto,
  esImagen,
  nombreDescargaSeguro,
  tipoPorFirma,
} from "@/lib/coberturas/adjuntos";
import { createClient } from "@/lib/supabase/server";

// /coberturas/adjuntos/<id>: entrega fotos o PDF privados de cob_adjuntos (Etapa 3, Tarea 3.1).
//   - Sin extensión en la URL para pasar por el proxy y renovar sesión.
//   - Exige sesión activa, permiso gestiona_coberturas, RLS y política de Storage (nunca service_role);
//     ante cualquier rechazo devuelve 404 para no confirmar existencia.
//   - Revalida la firma de bytes antes de entregar; nunca loguea nombres ni rutas.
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
  if (!(await puedeGestionarCoberturas(usuario)) || !esIdAdjunto(id)) return noEncontrado();

  const supabase = await createClient();
  const { data: adjunto } = await supabase
    .from("cob_adjuntos")
    .select("ruta, mime, nombre")
    .eq("id", id)
    .maybeSingle();
  if (!adjunto) return noEncontrado();

  const { data: archivo, error } = await supabase.storage
    .from(BUCKET_COBERTURAS)
    .download(adjunto.ruta as string);
  if (error || !archivo) return noEncontrado();

  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const mime = adjunto.mime as string;
  if (tipoPorFirma(bytes.subarray(0, BYTES_FIRMA)) !== mime) return noEncontrado();

  const nombre = adjunto.nombre as string;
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
