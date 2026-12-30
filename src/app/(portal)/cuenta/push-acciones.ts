"use server";

import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TEXTOS_PUSH } from "@/lib/push/textos";
import { validarSuscripcionPush } from "@/lib/push/validar";

export type ResultadoPush = { ok?: boolean; error?: string };

export async function guardarSuscripcionPush(entrada: unknown): Promise<ResultadoPush> {
  await exigirUsuarioHabilitado();
  const validacion = validarSuscripcionPush(entrada);
  if (!validacion.ok) return { error: validacion.error };

  const supabase = await createClient();
  // Si el navegador re-suscribió con el mismo endpoint, reemplazamos la fila
  // anterior para evitar error de clave única y actualizar su marca de tiempo.
  const { error: errorBorrado } = await supabase
    .from("push_suscripciones")
    .delete()
    .eq("endpoint", validacion.datos.endpoint);
  if (errorBorrado) {
    console.error("push: error al limpiar suscripción previa:", errorBorrado.code ?? "sin código");
    return { error: TEXTOS_PUSH.errorActivar };
  }

  const { error } = await supabase.from("push_suscripciones").insert(validacion.datos);
  if (error) {
    console.error("push: error al guardar suscripción:", error.code ?? "sin código");
    return { error: TEXTOS_PUSH.errorActivar };
  }

  return { ok: true };
}

export async function borrarSuscripcionPush(endpoint: string): Promise<ResultadoPush> {
  await exigirUsuarioHabilitado();
  if (typeof endpoint !== "string") return { error: TEXTOS_PUSH.errorDatos };
  const limpio = endpoint.trim();
  if (!limpio.startsWith("https://") || limpio.length > 2048 || /\s/.test(limpio)) {
    return { error: TEXTOS_PUSH.errorDatos };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("push_suscripciones").delete().eq("endpoint", limpio);
  if (error) {
    console.error("push: error al borrar suscripción:", error.code ?? "sin código");
    return { error: TEXTOS_PUSH.errorDesactivar };
  }

  return { ok: true };
}
