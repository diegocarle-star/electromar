import { type NextRequest } from "next/server";
import { getUsuarioActual, puedeAutorizarFormularios, puedeGestionarCoberturas } from "@/lib/auth";
import {
  BYTES_FIRMA,
  esIdAdjunto,
  esImagen,
  esMimeAdjunto,
  nombreDescargaSeguro,
  tipoPorFirma,
} from "@/lib/coberturas/adjuntos";
import { BUCKET_FORMULARIOS, esRutaArchivoFormulario } from "@/lib/coberturas/formularios/archivos";
import { createClient } from "@/lib/supabase/server";

// /coberturas/formularios/archivos/<id>: entrega la foto o el PDF de un
// formulario de cronicidad (la usan el área y el médico).
//   - Exige sesión y uno de los dos permisos; cob_formulario_archivo decide si
//     ESE archivo se puede leer (el médico solo después de abrir el detalle de
//     la solicitud, así cada acceso queda anotado) y Storage lo vuelve a
//     controlar con la sesión de quien pide (nunca service_role).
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
  const permitido = (await puedeGestionarCoberturas(usuario)) || (await puedeAutorizarFormularios(usuario));
  if (!permitido || !esIdAdjunto(id)) return noEncontrado();

  const supabase = await createClient();
  const { data: archivo, error: errorArchivo } = await supabase.rpc("cob_formulario_archivo", { p_archivo_id: id });
  if (errorArchivo || typeof archivo !== "object" || archivo === null) return noEncontrado();
  const { ruta, nombre, mime } = archivo as Record<string, unknown>;
  if (!esRutaArchivoFormulario(ruta) || typeof nombre !== "string" || !esMimeAdjunto(mime)) return noEncontrado();

  const { data: blob, error } = await supabase.storage.from(BUCKET_FORMULARIOS).download(ruta);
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
