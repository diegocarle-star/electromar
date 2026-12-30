"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { usuarioAEmail } from "@/lib/usuarios";

export type EstadoLogin = { error?: string; usuario?: string };

export async function iniciarSesion(
  _prev: EstadoLogin,
  formData: FormData,
): Promise<EstadoLogin> {
  const usuario = String(formData.get("usuario") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!usuario || !password) {
    return { error: "Completá el usuario y la contraseña.", usuario };
  }

  const supabase = await createClient();
  const { data: authData, error } = await supabase.auth.signInWithPassword({
    email: usuarioAEmail(usuario),
    password,
  });

  if (error) {
    // Mensaje genérico a propósito: no revelamos si el usuario existe o no.
    return {
      error: "El usuario o la contraseña no coinciden. Revisalos e intentá de nuevo.",
      usuario,
    };
  }

  if (authData.user?.id) {
    const { data: perfil } = await supabase
      .from("perfiles")
      .select("tipo, debe_cambiar_clave")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (perfil?.tipo === "externo") {
      redirect(perfil.debe_cambiar_clave ? "/externo/cuenta?primera=1" : "/externo");
    }
  }

  redirect("/");
}
