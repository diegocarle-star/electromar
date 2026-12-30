"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual } from "@/lib/auth";
import { cerrarPresencia } from "./presencia/latida-acciones";

export async function cerrarSesion() {
  const supabase = await createClient();
  // Cerrar la sesión de presencia ANTES de invalidar auth (presencia_cerrar
  // necesita auth.uid()); presencia nunca impide salir.
  try {
    await cerrarPresencia();
  } catch {
    // Si no se pudo cerrar, la sesión vence por hueco >120 s.
  }
  await supabase.auth.signOut();
  redirect("/login");
}

// (Las consultas, que reemplazan a "Reportar un problema", tienen sus
// acciones en consultas/acciones.ts.)

// ---------------------------------------------------------------------

export type EstadoClave = { ok?: boolean; error?: string };

const LARGO_MINIMO = 10;

export async function cambiarClave(
  _prev: EstadoClave,
  formData: FormData,
): Promise<EstadoClave> {
  const actual = String(formData.get("actual") ?? "");
  const nueva = String(formData.get("nueva") ?? "");
  const repetida = String(formData.get("repetida") ?? "");

  if (!actual || !nueva || !repetida) {
    return { error: "Completá los tres campos." };
  }
  if (nueva.length < LARGO_MINIMO) {
    return { error: `La contraseña nueva tiene que tener al menos ${LARGO_MINIMO} caracteres.` };
  }
  if (nueva !== repetida) {
    return { error: "Las dos contraseñas nuevas no coinciden." };
  }
  if (nueva === actual) {
    return { error: "La contraseña nueva tiene que ser distinta de la actual." };
  }

  const usuario = await getUsuarioActual();
  const supabase = await createClient();

  // Confirmamos la contraseña actual antes de cambiarla, así nadie que
  // encuentre la sesión abierta en otra compu puede cambiarla.
  const { error: errorActual } = await supabase.auth.signInWithPassword({
    email: usuario.email,
    password: actual,
  });
  if (errorActual) {
    return { error: "La contraseña actual no es correcta." };
  }

  const { error } = await supabase.auth.updateUser({ password: nueva });
  if (error) {
    console.error("Error al cambiar contraseña:", error.message);
    return { error: "No se pudo cambiar la contraseña. Probá con otra más segura." };
  }
  // La marca de contraseña provisoria la apaga la base sola cuando la clave
  // cambia de verdad (disparador al_cambiar_clave sobre auth.users).
  return { ok: true };
}
