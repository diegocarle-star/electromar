"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TEXTOS } from "@/lib/novedades/textos";
import { esClaveAviso, MAXIMO_CLAVES } from "@/lib/novedades/avisos";

// Anota que quien está logueado leyó (o confirmó) un comunicado publicado.
// Quién y cuándo los pone la base; RLS solo deja anotar a nombre propio, si
// está activo y si el comunicado está publicado.
//
// Si ya estaba anotado, la base responde "duplicado" (23505): se toma como
// que ya está leído, sin mostrar error. Se eligió esto y no un "upsert"
// porque no necesita permisos de más sobre la tabla.
export async function marcarComunicadoLeido(comunicadoId: number): Promise<{ ok?: boolean; error?: string }> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !Number.isSafeInteger(comunicadoId) || comunicadoId <= 0) {
    return { error: TEXTOS.errorConfirmar };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("comunicado_lecturas").insert({ comunicado_id: comunicadoId });
  if (error && error.code !== "23505") {
    console.error("marcarComunicadoLeido:", comunicadoId, error.code ?? "sin código");
    return { error: TEXTOS.errorConfirmar };
  }

  // Que la página (y el recuadro del inicio) se vuelvan a armar ya leídos.
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// Notificaciones del día leídas (avisos_leidos). Una notificación leída deja
// de salir en la tarjeta y en la campana. Se marca al abrirla o con "Marcar
// leída" / "Marcar todas como leídas". Cada uno marca solo las suyas: la base
// pone el perfil (default auth.uid()) y RLS no deja otra cosa. Nunca se loguean
// las claves (llevan el nombre del cumpleañero).
// ---------------------------------------------------------------------

// Guarda las claves que todavía no estaban. Si dos pedidos se cruzan y una ya
// estaba (23505), se vuelve a intentar de a una ignorando las repetidas.
async function guardarLeidas(claves: string[]): Promise<boolean> {
  const supabase = await createClient();
  const { data: ya, error: errorLeer } = await supabase.from("avisos_leidos").select("clave").in("clave", claves);
  if (errorLeer) {
    console.error("avisos_leidos (leer):", errorLeer.code ?? "sin código");
    return false;
  }
  const yaEstan = new Set((ya ?? []).map((f) => f.clave as string));
  const nuevas = claves.filter((c) => !yaEstan.has(c));
  if (nuevas.length === 0) return true;

  const { error } = await supabase.from("avisos_leidos").insert(nuevas.map((clave) => ({ clave })));
  if (!error) return true;
  if (error.code !== "23505") {
    console.error("avisos_leidos (guardar):", error.code ?? "sin código");
    return false;
  }
  for (const clave of nuevas) {
    const { error: e } = await supabase.from("avisos_leidos").insert({ clave });
    if (e && e.code !== "23505") {
      console.error("avisos_leidos (guardar de a una):", e.code ?? "sin código");
      return false;
    }
  }
  return true;
}

// Una notificación (al abrirla o con "Marcar leída").
export async function marcarAvisoLeido(clave: string): Promise<{ ok?: boolean; error?: string }> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !esClaveAviso(clave)) return { error: TEXTOS.errorMarcarLeida };
  if (!(await guardarLeidas([clave]))) return { error: TEXTOS.errorMarcarLeida };
  // Que la tarjeta y la campana se vuelvan a armar sin esta.
  refresh();
  return { ok: true };
}

// "Marcar todas como leídas": las claves que se ven en la tarjeta (hasta 100).
export async function marcarAvisosLeidos(claves: string[]): Promise<{ ok?: boolean; error?: string }> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !Array.isArray(claves) || claves.length === 0 || claves.length > MAXIMO_CLAVES) {
    return { error: TEXTOS.errorMarcarLeida };
  }
  if (!claves.every(esClaveAviso)) return { error: TEXTOS.errorMarcarLeida };
  if (!(await guardarLeidas([...new Set(claves)]))) return { error: TEXTOS.errorMarcarLeida };
  refresh();
  return { ok: true };
}
