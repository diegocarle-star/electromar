"use server";

// Áreas (02/12, docs/PLAN_AREAS.md): crear, renombrar y borrar. Escriben con la
// sesión del admin: lo permite la política "areas: solo admin modifica" (RLS),
// sin migración. Al borrar, la base saca el área a las personas (cascade) y sus
// herramientas pasan a "General" (set null).
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import type { EstadoAdmin } from "@/app/(portal)/admin/acciones";
import { buscarRepetida, limpiarNombre, validarNombre, type Area } from "@/lib/areas/reglas";
import { TEXTOS_AREAS } from "@/lib/areas/textos";

const UNICO_REPETIDO = "23505";

function leerId(formData: FormData): number | null {
  const id = Number(formData.get("id"));
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Nombre limpio y válido, y que no lo tenga otra área. Devuelve el nombre o el error.
async function revisarNombre(formData: FormData, exceptoId?: number): Promise<{ nombre: string } | { error: string }> {
  const nombre = limpiarNombre(formData.get("nombre"));
  const problema = validarNombre(nombre);
  if (problema) return { error: problema };

  const supabase = await createClient();
  const { data, error } = await supabase.from("areas").select("id, nombre");
  if (error) {
    console.error("areas (leer):", error.code ?? "sin_codigo");
    return { error: TEXTOS_AREAS.errorGenerico };
  }
  const repetida = buscarRepetida(nombre, (data ?? []) as Area[], exceptoId);
  if (repetida) return { error: TEXTOS_AREAS.repetida(repetida.nombre) };
  return { nombre };
}

function errorDeBase(accion: string, error: { code?: string }, nombre: string): EstadoAdmin {
  // Dos admins con el mismo nombre a la vez: frena el "unique" de la base.
  if (error.code === UNICO_REPETIDO) return { error: TEXTOS_AREAS.repetida(nombre) };
  console.error(`${accion}:`, error.code ?? "sin_codigo");
  return { error: TEXTOS_AREAS.errorGenerico };
}

export async function crearArea(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const revisado = await revisarNombre(formData);
  if ("error" in revisado) return revisado;

  const supabase = await createClient();
  const { error } = await supabase.from("areas").insert({ nombre: revisado.nombre });
  if (error) return errorDeBase("crearArea", error, revisado.nombre);

  refresh();
  return { ok: true };
}

export async function renombrarArea(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const id = leerId(formData);
  if (!id) return { error: TEXTOS_AREAS.errorGenerico };
  const revisado = await revisarNombre(formData, id);
  if ("error" in revisado) return revisado;

  const supabase = await createClient();
  const { data, error } = await supabase.from("areas").update({ nombre: revisado.nombre }).eq("id", id).select("id");
  if (error) return errorDeBase("renombrarArea", error, revisado.nombre);
  // Otro admin la borró mientras tanto: no tocó ninguna fila.
  if (!data || data.length === 0) return { error: TEXTOS_AREAS.noExiste };

  refresh();
  return { ok: true };
}

export async function borrarArea(_prev: EstadoAdmin, formData: FormData): Promise<EstadoAdmin> {
  await exigirAdmin();
  const id = leerId(formData);
  if (!id) return { error: TEXTOS_AREAS.errorGenerico };

  const supabase = await createClient();
  const { data, error } = await supabase.from("areas").delete().eq("id", id).select("id");
  if (error) {
    console.error("borrarArea:", error.code ?? "sin_codigo");
    return { error: TEXTOS_AREAS.errorGenerico };
  }
  if (!data || data.length === 0) return { error: TEXTOS_AREAS.noExiste };

  refresh();
  return { ok: true };
}
