"use server";

import { refresh, revalidatePath } from "next/cache";
import type { EstadoAdmin } from "@/app/(portal)/admin/acciones";
import { exigirAdmin } from "@/lib/auth";
import { codigoErrorExterno, textoErrorExterno } from "@/lib/externos/estado";
import { validarNombreExterno } from "@/lib/externos/validaciones";
import { createClient } from "@/lib/supabase/server";

export async function crearExternoAccion(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const rNombre = validarNombreExterno(String(formData.get("nombre") ?? ""));
  if ("error" in rNombre && rNombre.error) return { error: rNombre.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_externo", {
    p_id: null,
    p_nombre: rNombre.valor,
    p_activo: true,
  });
  if (error) {
    const codigo = codigoErrorExterno(error.message);
    if (codigo === "desconocido") console.error("crearExternoAccion:", error.code ?? "sin_codigo");
    return { error: textoErrorExterno(error.message) };
  }

  revalidatePath("/admin/usuarios");
  revalidatePath("/consultas-externas");
  refresh();
  return { ok: true };
}

export async function guardarExternoAccion(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "Organización externa inválida." };

  const rNombre = validarNombreExterno(String(formData.get("nombre") ?? ""));
  if ("error" in rNombre && rNombre.error) return { error: rNombre.error };

  const activo = formData.get("activo") === "true" || formData.get("activo") === "on";

  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_externo", {
    p_id: id,
    p_nombre: rNombre.valor,
    p_activo: activo,
  });
  if (error) {
    const codigo = codigoErrorExterno(error.message);
    if (codigo === "desconocido") console.error("guardarExternoAccion:", error.code ?? "sin_codigo");
    return { error: textoErrorExterno(error.message) };
  }

  revalidatePath("/admin/usuarios");
  revalidatePath("/consultas-externas");
  revalidatePath("/externo");
  refresh();
  return { ok: true };
}
