"use server";

import { revalidatePath } from "next/cache";
import { exigirCoberturas } from "@/lib/auth";
import { esImportacion } from "@/lib/coberturas/cierres";
import { ERRORES_CIERRE, textoDeErrorCierre } from "@/lib/coberturas/cierres-textos";
import { ERROR_GENERICO } from "@/lib/coberturas/textos";
import { createClient } from "@/lib/supabase/server";

// Cerrar una importación (pedidos o padrón), una sola vez y a propósito. Arranca con
// exigirCoberturas() (el permiso, no ser admin); la base vuelve a validar todo. No hay
// acción para reabrir: eso lo hace Sistemas. Nunca se loguea nada más que el código.
export async function cerrarImportacion(cual: unknown): Promise<{ error: string } | { ok: true }> {
  await exigirCoberturas();
  if (!esImportacion(cual)) return { error: ERRORES_CIERRE.importacion_desconocida };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_cerrar_importacion", { p_cual: cual });
  if (error) {
    const texto = textoDeErrorCierre(error.message);
    if (!texto) console.error("cob_cerrar_importacion falló:", error.code ?? "sin código");
    return { error: texto ?? ERROR_GENERICO };
  }
  revalidatePath("/coberturas", "layout");
  return { ok: true };
}
