import "server-only";
import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { enviarPushAvisoDirecto } from "@/lib/push/enviar";
import { ERROR_GENERICO_AVISOS_DIRECTOS, esErrorConocidoAvisoDirecto, textoDeErrorAvisoDirecto } from "./textos";
import type { ResultadoAviso } from "./tipos";

// Piezas de las Server Actions. Pueden llevar DATOS DE SALUD: a los logs van
// solo el nombre de la función y el código de error.

export const esIdAviso = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export const ERROR_DATOS_AVISO: ResultadoAviso = { error: ERROR_GENERICO_AVISOS_DIRECTOS };

export function traducirErrorAviso(funcion: string, error: { message: string; code?: string }): string {
  if (!esErrorConocidoAvisoDirecto(error.message)) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return textoDeErrorAvisoDirecto(error.message);
}

// El push sale después de responder y nunca frena la acción.
export function avisarPushAviso(id: number): void {
  after(async () => {
    try {
      await enviarPushAvisoDirecto(await createClient(), id);
    } catch {
      console.error("push: fallo inesperado al avisar un aviso directo");
    }
  });
}

export function refrescarAvisos(id: number): void {
  revalidatePath("/avisos-directos");
  revalidatePath(`/avisos-directos/${id}`);
  refresh();
}
