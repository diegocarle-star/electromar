import "server-only";
import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { enviarPushVacaciones } from "@/lib/push/enviar";
import { ERROR_GENERICO_VACACIONES, esErrorConocidoVacaciones, textoDeErrorVacaciones } from "./textos";

// Piezas compartidas por las Server Actions del empleado y del administrador.
// Nada de lo que pasa acá loguea observaciones, motivos, fechas ni nombres.

export type ResultadoVacaciones = { ok: true; id?: number; error?: undefined } | { ok?: undefined; id?: undefined; error: string };

export const esIdPedido = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
export const esUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

export const ERROR_DATOS_VACACIONES: ResultadoVacaciones = { error: ERROR_GENERICO_VACACIONES };

export function errorDeBase(funcion: string, error: { message: string; code?: string }): ResultadoVacaciones {
  if (!esErrorConocidoVacaciones(error.message)) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return { error: textoDeErrorVacaciones(error.message) };
}

// El push sale después de responder y nunca frena la acción.
export function avisarPushVacaciones(id: number, paraAdmin: boolean): void {
  after(async () => {
    try {
      await enviarPushVacaciones(await createClient(), id, paraAdmin);
    } catch {
      console.error("push: fallo inesperado al avisar unas vacaciones");
    }
  });
}

export function refrescarVacaciones(): void {
  revalidatePath("/mi-jornada");
  revalidatePath("/mi-jornada/vacaciones");
  revalidatePath("/admin/vacaciones");
  revalidatePath("/admin/vacaciones/personas");
  revalidatePath("/admin/vacaciones/historial");
  // La ficha tiene [id]: hace falta el archivo de la ruta (con su grupo) y el tipo.
  revalidatePath("/(portal)/admin/vacaciones/personas/[id]", "page");
  revalidatePath("/presencia");
  refresh();
}
