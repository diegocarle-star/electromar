import "server-only";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { enviarPushTareasNuevas } from "@/lib/push/enviar";
import { emparejarTareasCreadas } from "@/lib/push/validar";
import { codigoDeError, validarNuevaTarea } from "./validar";
import { ERROR_GENERICO, ERRORES_TAREAS } from "./textos";

// La parte común de crear tareas: la usan `crearTareas` (admin) y
// `crearTareasAsignadas` (quien asigna sin ser admin). Cada acción hace su
// propio control de acceso antes de llamar acá y decide a dónde redirige; la
// base (crear_tareas) vuelve a controlar quién puede asignarle a quién. Vive
// acá y no en un archivo "use server" para que no se pueda llamar desde el
// navegador. Nunca se loguean títulos ni nombres: solo códigos de error.

export type DatosNuevaTareaForm = { titulo: string; descripcion: string; asignados: string[]; vence: string; empresa: string };

export type ResultadoCrear = { error: string } | { creadas: number };

const CODIGOS = Object.keys(ERRORES_TAREAS);

function traducir(error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message, CODIGOS);
  if (!codigo) console.error("crear_tareas falló:", error.code ?? "sin código");
  return codigo ? ERRORES_TAREAS[codigo] : ERROR_GENERICO;
}

// Valida, crea una tarea por persona y programa el push para después de responder.
// `esAdmin` decide cómo se piden las suscripciones del push.
export async function crearTareasConAviso(datos: DatosNuevaTareaForm, esAdmin: boolean): Promise<ResultadoCrear> {
  const v = validarNuevaTarea(datos ?? {}, new Date());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crear_tareas", {
    p_titulo: v.datos.titulo,
    p_descripcion: v.datos.descripcion,
    p_asignados: v.datos.asignados,
    // "AAAA-MM-DDTHH:MM" en hora de Argentina: la base la pasa a UTC.
    p_vence: v.datos.vence,
    p_empresa: v.datos.empresa,
  });
  if (error) return { error: traducir(error) };

  const pares = emparejarTareasCreadas(v.datos.asignados, data);
  if (pares.length > 0) {
    after(async () => {
      try {
        const sb = await createClient();
        await enviarPushTareasNuevas(sb, pares, v.datos.titulo, esAdmin);
      } catch {
        console.error("push: fallo inesperado al enviar avisos");
      }
    });
  }

  return { creadas: Array.isArray(data) ? data.length : 0 };
}
