import { type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual } from "@/lib/auth";
import { modoDemo } from "@/lib/recibos";
import { puedeCargarRecibos } from "@/lib/recibos-carga";
import { pdfDeEjemplo, RECIBOS_DEMO } from "@/lib/recibos/demo";
import { almacenDemo } from "@/lib/recibos/demo-carga";
import { esUuid, etiquetaPeriodo, etiquetaTipo, nombreDescarga, type TipoRecibo } from "@/lib/recibos/formato";

// /recibos/<id>/pdf: entrega el PDF de un recibo.
//   - Sin "?descargar=1" se abre en la pestaña; con eso, se descarga.
//   - El archivo se baja de Storage CON LA SESIÓN de quien lo pide: si las
//     políticas no lo dejan, Storage no lo entrega. Acá no hay clave maestra.
//   - Si no existe o no tiene permiso responde 404 (y no 403), para no
//     confirmarle a nadie que ese recibo existe.

// "no-store": ni el navegador ni ningún intermediario guardan una copia.
const SIN_CACHE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

const respuesta = (estado: number, texto: string) =>
  new Response(texto, { status: estado, headers: { ...SIN_CACHE, "Content-Type": "text/plain; charset=utf-8" } });
const noEncontrado = () => respuesta(404, "No encontramos ese recibo.");

function cabecerasPdf(periodo: string, tipo: TipoRecibo, descargar: boolean, bytes?: number) {
  return {
    ...SIN_CACHE,
    "Content-Type": "application/pdf",
    "Content-Disposition": `${descargar ? "attachment" : "inline"}; filename="${nombreDescarga(periodo, tipo)}"`,
    ...(bytes ? { "Content-Length": String(bytes) } : {}),
  };
}

type FilaLote = { periodo: string; tipo: string; estado: string };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const descargar = request.nextUrl.searchParams.get("descargar") === "1";

  // Sin sesión, getUsuarioActual() manda al login.
  const usuario = await getUsuarioActual();
  if (!usuario.activo || usuario.debeCambiarClave || !esUuid(id)) return noEncontrado();

  // Modo "Datos de ejemplo": un PDF inventado, sin tocar la base ni Storage.
  if (modoDemo()) {
    // Los de "Mis recibos" de ejemplo, o los de la carga de ejemplo (solo para
    // quien puede cargar).
    const deCarga = (await puedeCargarRecibos(usuario)) ? almacenDemo().recibos.find((r) => r.id === id) : undefined;
    const loteCarga = deCarga && almacenDemo().lotes.find((l) => l.id === deCarga.loteId);
    const demo = RECIBOS_DEMO.find((r) => r.id === id) ?? (loteCarga && { periodo: loteCarga.periodo, tipo: loteCarga.tipo });
    if (!demo) return noEncontrado();
    const pdf = pdfDeEjemplo([
      "RECIBO DE EJEMPLO",
      "Datos inventados: no es un recibo real.",
      "",
      `${etiquetaTipo(demo.tipo)} - ${etiquetaPeriodo(demo.periodo)}`,
      "Portal interno de Pensando Salud",
    ]);
    return new Response(pdf, { headers: cabecerasPdf(demo.periodo, demo.tipo, descargar, pdf.length) });
  }

  // 1) ¿Existe y lo puedo ver? Lo decide RLS: si no, la consulta vuelve vacía.
  const supabase = await createClient();
  const { data: recibo } = await supabase
    .from("recibos")
    .select("id, perfil_id, archivo_path, recibo_lotes(periodo, tipo, estado)")
    .eq("id", id)
    .maybeSingle();
  const lote = (Array.isArray(recibo?.recibo_lotes) ? recibo.recibo_lotes[0] : recibo?.recibo_lotes) as
    | FilaLote
    | null
    | undefined;
  if (!recibo || !lote) return noEncontrado();

  // 2) Bajar el archivo de Storage (segunda barrera: sus propias políticas).
  const { data: archivo, error: errorArchivo } = await supabase.storage.from("recibos").download(recibo.archivo_path);
  if (errorArchivo || !archivo) return noEncontrado();

  // 3) Dejar registro ANTES de entregar: si no se puede anotar, no se entrega.
  if (recibo.perfil_id === usuario.id && lote.estado === "publicado") {
    const { error } = await supabase.rpc("marcar_recibo_visto", { p_recibo: id });
    if (error) return error.message.includes("demasiados_pedidos") ? demasiados() : noEncontrado();
  }
  const { error: errorRegistro } = await supabase.rpc("registrar_descarga", { p_recibo: id });
  if (errorRegistro) return errorRegistro.message.includes("demasiados_pedidos") ? demasiados() : noEncontrado();

  // 4) Entregar. Se pasa "en streaming" (por partes, sin armar otra copia en memoria).
  return new Response(archivo.stream(), {
    headers: cabecerasPdf(lote.periodo, lote.tipo as TipoRecibo, descargar, archivo.size),
  });
}

const demasiados = () => respuesta(429, "Abriste muchos recibos seguidos. Probá de nuevo en un rato.");
