"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { FILTROS_ADMIN, type FiltroAdmin } from "@/lib/consultas";
import { ESTADOS, type EstadoReporte } from "@/lib/reportes";

// Cambio de estado a mano desde el chat de una consulta (botones de admin).
export async function cambiarEstadoReporte(formData: FormData) {
  await exigirAdmin();

  const id = Number(formData.get("id"));
  const estado = String(formData.get("estado")) as EstadoReporte;
  if (!Number.isSafeInteger(id) || id <= 0) redirect("/admin/reportes");
  // El filtro de la lista se conserva (solo si es uno de los conocidos).
  const filtro = String(formData.get("filtro")) as FiltroAdmin;
  const conFiltro = FILTROS_ADMIN.includes(filtro) ? `filtro=${filtro}` : "";
  const volver = `/admin/reportes/${id}${conFiltro ? `?${conFiltro}` : ""}`;
  const volverConError = `/admin/reportes/${id}?error=1${conFiltro ? `&${conFiltro}` : ""}`;
  if (!ESTADOS.includes(estado)) redirect(volverConError);

  // La base solo deja cambiar la columna "estado", y solo a un admin (RLS).
  // Quién y cuándo lo cambió lo anota la base sola.
  const supabase = await createClient();
  const { error } = await supabase.from("reportes").update({ estado }).eq("id", id);
  if (error) {
    console.error("cambiarEstadoReporte:", id, error.code);
    redirect(volverConError);
  }

  redirect(volver);
}
