"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { puedeAsignarTareas } from "@/lib/tareas";
import { crearTareasConAviso, type DatosNuevaTareaForm } from "@/lib/tareas/crear";
import { MINIMO_MENSAJE, validarTexto } from "@/lib/consultas/formato";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";
import { codigoDeError, limpiar, validarMotivo, validarPlazo } from "@/lib/tareas/validar";
import { ERROR_GENERICO, ERRORES_TAREAS } from "@/lib/tareas/textos";

// Acciones del empleado sobre SUS tareas. Quién puede hacer qué lo decide la
// base (cambiar_estado_tarea): acá se verifica la sesión, se revisan los
// datos y se traduce el error. Nunca se loguean títulos ni motivos.

export type Resultado = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_TAREAS);

// No se exporta: en un archivo "use server", todo lo exportado se puede
// llamar desde el navegador.
function traducirError(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message, CODIGOS);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_TAREAS[codigo] : ERROR_GENERICO;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

type Cambio = "bloqueada" | "pendiente" | "completada";
const CAMBIOS: readonly Cambio[] = ["bloqueada", "pendiente", "completada"];

// Crea una tarea por persona elegida de la lista de quien asigna (permiso
// "Puede asignar tareas", que no es admin) y vuelve a "Asignadas". Sin el
// permiso se corta acá; la base (crear_tareas) además controla a quién.
export async function crearTareasAsignadas(datos: DatosNuevaTareaForm): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!(await puedeAsignarTareas(usuario))) return { error: ERRORES_TAREAS.no_autorizado };
  const r = await crearTareasConAviso(datos, false);
  if ("error" in r) return r;
  redirect(`/tareas/asignadas?ok=creadas&n=${r.creadas}`);
}

// Bloquear (con motivo), desbloquear o marcar completada.
export async function cambiarMiTarea(tareaId: number, estado: Cambio, motivo?: string): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_TAREAS.no_autorizado };
  if (!esId(tareaId) || !CAMBIOS.includes(estado)) return { error: ERROR_GENERICO };

  let motivoLimpio: string | null = null;
  if (estado === "bloqueada") {
    const problema = validarMotivo(motivo);
    if (problema) return { error: problema };
    motivoLimpio = limpiar(motivo as string);
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("cambiar_estado_tarea", {
    p_tarea_id: tareaId,
    p_estado: estado,
    p_motivo: motivoLimpio,
  });
  if (error) return { error: traducirError("cambiar_estado_tarea", error) };

  // Que la página, la tarjeta del día y la campana se vuelvan a armar.
  refresh();
  return { ok: true };
}

// Habilita una tarea vencida de otra persona con un motivo y una nueva fecha
// límite ("AAAA-MM-DDTHH:MM", hora de Argentina). La usan la pantalla
// "Vencidas para habilitar" y el detalle del admin. Quién puede (el permiso
// habilita_vencidas, nunca en la propia) lo decide la base.
export async function habilitarTarea(tareaId: number, motivo: string, hasta: string): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_TAREAS.no_autorizado };
  if (!esId(tareaId)) return { error: ERROR_GENERICO };
  const problemaMotivo = validarMotivo(motivo);
  if (problemaMotivo) return { error: problemaMotivo };
  const problemaFecha = validarPlazo(hasta, new Date());
  if (problemaFecha) return { error: problemaFecha };

  const supabase = await createClient();
  const { error } = await supabase.rpc("habilitar_tarea_vencida", {
    p_tarea_id: tareaId,
    p_motivo: limpiar(motivo),
    p_hasta: hasta,
  });
  if (error) return { error: traducirError("habilitar_tarea_vencida", error) };

  refresh();
  return { ok: true };
}

// Suma un mensaje al chat de una tarea. Lo usan el asignado y los admins: la
// base decide si esta persona puede escribir ahí (enviar_mensaje_tarea) y
// frena en las anuladas. Nunca se loguea el texto.
// Con `adjunto`, el archivo ya lo subió el navegador a Storage (F4 de Baltazar):
// la base comprueba que sea de esta tarea y lo haya subido quien escribe. Un
// mensaje con adjunto puede ir sin texto.
export async function enviarMensajeTarea(tareaId: number, texto: string, adjunto?: AdjuntoSubido): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_TAREAS.no_autorizado };
  if (!esId(tareaId) || typeof texto !== "string") return { error: ERROR_GENERICO };
  if (adjunto !== undefined && !esAdjuntoSubido(adjunto)) return { error: ERRORES_TAREAS.adjunto_invalido };

  const problema = validarTexto(texto, MINIMO_MENSAJE);
  if (problema && !(adjunto && problema === "texto_vacio")) return { error: ERRORES_TAREAS[problema] };

  const supabase = await createClient();
  const { error } = await supabase.rpc("enviar_mensaje_tarea", {
    p_tarea_id: tareaId,
    p_texto: texto,
    ...(adjunto ? { p_adjunto_ruta: adjunto.ruta, p_adjunto_nombre: adjunto.nombre, p_adjunto_mime: adjunto.mime } : {}),
  });
  if (error) return { error: traducirError("enviar_mensaje_tarea", error) };

  // Que la página, el punto de la lista y el número del menú se vuelvan a armar.
  refresh();
  return { ok: true };
}

// Avisa que quien abrió la tarea leyó el chat. La base marca el lado que
// corresponde (asignado o admin) y a cualquier otro le dice que no existe.
export async function marcarTareaLeida(tareaId: number): Promise<void> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !esId(tareaId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_tarea_leida", { p_tarea_id: tareaId });
  if (error) {
    console.error("marcar_tarea_leida falló:", tareaId, error.code ?? "sin código");
    return;
  }
  refresh();
}
