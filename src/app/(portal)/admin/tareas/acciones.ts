"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { crearTareasConAviso, type DatosNuevaTareaForm } from "@/lib/tareas/crear";
import { codigoDeError, limpiar, validarEmpresa, validarMotivo, validarPlazo } from "@/lib/tareas/validar";
import { ERROR_GENERICO, ERRORES_TAREAS } from "@/lib/tareas/textos";

// Acciones de administración de Tareas. Cada una vuelve a comprobar que quien
// llama es admin (exigirAdmin) y, además, la base lo vuelve a controlar
// (crear_tareas, cambiar_estado_tarea y cambiar_plazo_tarea). Nunca se
// loguean títulos, motivos ni nombres: solo ids y códigos de error.

export type Resultado = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_TAREAS);

function traducir(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message, CODIGOS);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_TAREAS[codigo] : ERROR_GENERICO;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

// Crea una tarea por persona elegida y vuelve a la lista.
export async function crearTareas(datos: DatosNuevaTareaForm): Promise<Resultado> {
  await exigirAdmin();
  const r = await crearTareasConAviso(datos, true);
  if ("error" in r) return r;
  redirect(`/admin/tareas?ok=creadas&n=${r.creadas}`);
}

// Anular (con motivo). No cuenta en el registro y no se reabre.
export async function anularTarea(tareaId: number, motivo: string): Promise<Resultado> {
  await exigirAdmin();
  if (!esId(tareaId)) return { error: ERROR_GENERICO };
  const problema = validarMotivo(motivo);
  if (problema) return { error: problema };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cambiar_estado_tarea", {
    p_tarea_id: tareaId,
    p_estado: "anulada",
    p_motivo: limpiar(motivo),
  });
  if (error) return { error: traducir("cambiar_estado_tarea", error) };

  refresh();
  return { ok: true };
}

// Cambia la empresa de una tarea abierta ("" = Sin asignar). Queda en el historial.
export async function cambiarEmpresa(tareaId: number, empresa: string): Promise<Resultado> {
  await exigirAdmin();
  if (!esId(tareaId)) return { error: ERROR_GENERICO };
  const v = validarEmpresa(empresa);
  if (v === "invalida") return { error: ERRORES_TAREAS.empresa_invalida };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cambiar_empresa_tarea", { p_tarea_id: tareaId, p_empresa: v });
  if (error) return { error: traducir("cambiar_empresa_tarea", error) };

  refresh();
  return { ok: true };
}

// Cambia la fecha límite de una tarea abierta (queda en el historial).
export async function cambiarPlazo(tareaId: number, vence: string): Promise<Resultado> {
  await exigirAdmin();
  if (!esId(tareaId)) return { error: ERROR_GENERICO };
  const problema = validarPlazo(vence, new Date());
  if (problema) return { error: problema };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cambiar_plazo_tarea", { p_tarea_id: tareaId, p_vence: vence });
  if (error) return { error: traducir("cambiar_plazo_tarea", error) };

  refresh();
  return { ok: true };
}
