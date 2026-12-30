"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { validarFicha } from "@/lib/capacitaciones/validar";

export type EstadoCapacitacion = { error?: string };

export async function guardarCapacitacion(
  _prev: EstadoCapacitacion,
  formData: FormData,
): Promise<EstadoCapacitacion> {
  await exigirAdmin();

  const idCrudo = String(formData.get("id") ?? "");
  const id = idCrudo === "" ? null : Number(idCrudo);
  if (id !== null && (!Number.isInteger(id) || id <= 0)) return { error: "No se encontró la capacitación." };

  let preguntas: unknown;
  try {
    preguntas = JSON.parse(String(formData.get("preguntas") ?? "[]"));
  } catch {
    return { error: "No se pudo leer el cuestionario. Recargá la página." };
  }

  const validacion = validarFicha({
    titulo: String(formData.get("titulo") ?? ""),
    descripcion: String(formData.get("descripcion") ?? ""),
    video: String(formData.get("video") ?? ""),
    publicada: formData.get("publicada") === "on",
    orden: String(formData.get("orden") ?? ""),
    serie: String(formData.get("serie") ?? ""),
    preguntas,
  });
  if (!validacion.ok) return { error: validacion.error };

  // La función de la base guarda la ficha y el cuestionario en un solo paso
  // (todo o nada) y vuelve a comprobar que quien llama sea admin.
  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_capacitacion", { p_id: id, p_datos: validacion.datos });
  if (error) {
    console.error("guardar_capacitacion:", error.message);
    return { error: "No se pudo guardar. Revisá los datos y probá de nuevo." };
  }

  redirect(`/admin/capacitaciones?ok=${id === null ? "creada" : "guardada"}`);
}

export async function borrarCapacitacion(
  _prev: EstadoCapacitacion,
  formData: FormData,
): Promise<EstadoCapacitacion> {
  await exigirAdmin();

  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: "No se encontró la capacitación." };
  if (formData.get("confirmo") !== "on") {
    return { error: "Tildá la casilla para confirmar que querés borrarla." };
  }

  // RLS: solo funciona porque quien llama es admin. Borra en cascada el
  // cuestionario y los resultados.
  const supabase = await createClient();
  const { error } = await supabase.from("capacitaciones").delete().eq("id", id);
  if (error) {
    console.error("borrarCapacitacion:", error.message);
    return { error: "No se pudo borrar. Probá de nuevo." };
  }

  redirect("/admin/capacitaciones?ok=borrada");
}
