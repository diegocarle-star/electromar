"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { exigirMedicoCoberturas } from "@/lib/auth";
import { hrefBandeja } from "@/lib/coberturas/formularios/bandeja";
import { codigoDeDecision, mensajeErrorDecision } from "@/lib/coberturas/formularios/medico-textos";
import { ERRORES_FORMULARIOS } from "@/lib/coberturas/formularios/textos";
import { validarDecision } from "@/lib/coberturas/formularios/validar";
import { enviarPushFormulario } from "@/lib/push/enviar";
import { createClient } from "@/lib/supabase/server";

// Autorizar o rechazar un formulario. Arranca con exigirMedicoCoberturas() (el
// permiso, no ser admin), revisa los datos con las mismas reglas que la
// pantalla y llama a cob_decidir_formulario, que vuelve a controlar todo
// (también que no lo decida quien lo cargó). Nunca se loguea nada de los
// datos: solo el código del error.
export type ResultadoDecidir = { error?: string; codigo?: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export async function decidirFormulario(solicitudId: unknown, autoriza: unknown, motivo: unknown): Promise<ResultadoDecidir> {
  await exigirMedicoCoberturas();
  if (!esId(solicitudId)) return { error: ERRORES_FORMULARIOS.datos_invalidos, codigo: "datos_invalidos" };
  const v = validarDecision(autoriza, motivo);
  if (!v.ok) return { error: v.error, codigo: v.codigo };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_decidir_formulario", {
    p_id: solicitudId,
    p_autoriza: v.datos.p_autoriza,
    p_motivo: v.datos.p_motivo,
  });
  if (error) {
    const codigo = codigoDeDecision(error.message);
    if (!codigo) console.error("cob_decidir_formulario falló:", error.code ?? "sin código");
    return { error: mensajeErrorDecision(error.message), ...(codigo ? { codigo } : {}) };
  }

  // Aviso a quien lo cargó (sin datos de salud). Va aparte: si falla, la decisión ya está tomada.
  after(async () => {
    try {
      await enviarPushFormulario(await createClient(), solicitudId, v.datos.p_autoriza ? "autorizado" : "rechazado");
    } catch {
      console.error("push: fallo inesperado al avisar de una decisión");
    }
  });
  redirect(hrefBandeja("pendientes", 1, v.datos.p_autoriza ? "autorizado" : "rechazado"));
}
