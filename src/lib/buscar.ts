import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Resultado } from "@/lib/buscar/formato";
import type { TipoResultado } from "@/lib/buscar/textos";

// Buscador (pedido de Baltazar, F3). La función de la base corre con la
// sesión de quien busca (security invoker): RLS decide qué encuentra cada uno.
// Nunca se loguea lo buscado.
export async function buscar(q: string, limite = 5): Promise<Resultado[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("buscar", { p_q: q, p_limite: limite });
  if (error) {
    if (error.message.includes("busqueda_invalida")) throw new Error("busqueda_invalida");
    console.error("buscar:", error.code ?? "sin código");
    throw new Error("buscar");
  }
  const resultados = ((data ?? []) as Record<string, unknown>[]).map((f) => ({
    tipo: f.tipo as TipoResultado,
    id: Number(f.id),
    titulo: (f.titulo as string | null) ?? "",
    extracto: (f.extracto as string | null) ?? "",
    fecha: f.fecha as string,
    mio: Boolean(f.mio),
  }));
  return completarHerramientas(supabase, resultados);
}

// La función de la base devuelve el id de la herramienta, pero abrirla necesita
// el slug (/ir/<slug>) y saber si es un enlace externo. Se lee con la misma
// sesión: RLS vuelve a decidir, así que nunca se completa una que no se vea.
async function completarHerramientas(supabase: SupabaseClient, resultados: Resultado[]): Promise<Resultado[]> {
  const ids = resultados.filter((r) => r.tipo === "herramienta").map((r) => r.id);
  if (ids.length === 0) return resultados;
  const { data, error } = await supabase.from("herramientas").select("id, slug, tipo").in("id", ids);
  if (error) {
    console.error("buscar herramientas:", error.code ?? "sin código");
    throw new Error("buscar");
  }
  const porId = new Map((data ?? []).map((h) => [Number(h.id), h]));
  return resultados.flatMap((r) => {
    if (r.tipo !== "herramienta") return [r];
    const h = porId.get(r.id);
    // Sin fila (se la sacaron entre las dos lecturas): no se ofrece.
    return h ? [{ ...r, slug: h.slug as string, externa: h.tipo === "enlace" }] : [];
  });
}
