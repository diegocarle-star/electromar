"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { validarCumple } from "@/lib/novedades/validar";
import { TEXTOS } from "@/lib/novedades/textos";

// "Mi cumpleaños" en Mi cuenta: cada uno carga, cambia o quita SOLO el suyo
// (lo garantizan las políticas "el propio" de la base). Cargarlo uno mismo es
// el OK que pedía Novedades para mostrarlo. Solo día y mes, nunca el año.
// Aunque la página /cuenta use getUsuarioActual, estas acciones exigen la
// cuenta habilitada (con la contraseña provisoria, primero hay que cambiarla).
// Nunca se loguea la fecha.

export type ResultadoCumple = { ok?: boolean; error?: string };

export async function guardarMiCumple(dia: number, mes: number): Promise<ResultadoCumple> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: TEXTOS.errorMiCumple };
  const v = validarCumple(dia, mes);
  if (!v.ok) return { error: v.error };

  // Sin "upsert": intentaría escribir perfil_id en el update, y esa columna no
  // se puede cambiar. Primero se cambia; si no había, se agrega.
  const supabase = await createClient();
  const { data, error } = await supabase.from("cumpleanos").update(v.datos).eq("perfil_id", usuario.id).select("perfil_id");
  if (error) {
    console.error("guardarMiCumple:", error.code ?? "sin código");
    return { error: TEXTOS.errorMiCumple };
  }
  if (!data?.length) {
    const { error: errorAlta } = await supabase.from("cumpleanos").insert({ perfil_id: usuario.id, ...v.datos });
    if (errorAlta) {
      console.error("guardarMiCumple (alta):", errorAlta.code ?? "sin código");
      return { error: TEXTOS.errorMiCumple };
    }
  }
  refresh();
  return { ok: true };
}

export async function quitarMiCumple(): Promise<ResultadoCumple> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: TEXTOS.errorMiCumple };
  const supabase = await createClient();
  const { error } = await supabase.from("cumpleanos").delete().eq("perfil_id", usuario.id);
  if (error) {
    console.error("quitarMiCumple:", error.code ?? "sin código");
    return { error: TEXTOS.errorMiCumple };
  }
  refresh();
  return { ok: true };
}
