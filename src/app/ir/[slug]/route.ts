import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// /ir/<slug>: registra que el usuario abrió la herramienta y lo lleva a destino.
// El destino sale de la base (solo un admin lo carga) y se valida de nuevo acá.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const inicio = new URL("/", request.url);

  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getClaims();
  if (!sesion?.claims) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // RLS decide si este usuario puede ver la herramienta.
  const { data: h } = await supabase
    .from("herramientas")
    .select("id, tipo, destino")
    .eq("slug", slug)
    .eq("activa", true)
    .maybeSingle();

  if (!h?.destino) {
    inicio.searchParams.set("aviso", "no-disponible");
    return NextResponse.redirect(inicio, 303);
  }

  let destino: URL;
  try {
    destino = h.tipo === "interna" ? new URL(h.destino, request.url) : new URL(h.destino);
  } catch {
    inicio.searchParams.set("aviso", "no-disponible");
    return NextResponse.redirect(inicio, 303);
  }

  const propio = new URL(request.url).origin;
  const valido =
    (h.tipo === "interna" && destino.origin === propio) ||
    (h.tipo === "enlace" && destino.protocol === "https:");
  if (!valido) {
    inicio.searchParams.set("aviso", "no-disponible");
    return NextResponse.redirect(inicio, 303);
  }

  // Registrar el uso no debe frenar al usuario si falla.
  const { error } = await supabase.from("uso_herramientas").insert({ herramienta_id: h.id });
  if (error) console.error("No se pudo registrar el uso:", error.message);

  return NextResponse.redirect(destino, 303);
}
