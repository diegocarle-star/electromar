"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { exigirCoberturas } from "@/lib/auth";
import { codigoErrorFormulario, ERRORES_FORMULARIOS, mensajeErrorFormulario } from "@/lib/coberturas/formularios/textos";
import { TEXTOS_FORMULARIO } from "@/lib/coberturas/formularios/ficha-textos";
import { validarEnvio } from "@/lib/coberturas/formularios/validar";
import { enviarPushFormulario } from "@/lib/push/enviar";
import { createClient } from "@/lib/supabase/server";

// Acciones del formulario de cronicidad que autoriza el médico: enviar y
// cancelar. Arrancan con exigirCoberturas() (el permiso, no ser admin), revisan
// los datos con las mismas reglas que la pantalla y llaman a las RPC, que
// vuelven a controlar todo. Nunca se loguea nada de los datos: solo el código.

// codigo e indice dejan a la pantalla marcar el campo (y el medicamento) que falló.
export type ResultadoFormulario = { ok?: boolean; error?: string; codigo?: string; indice?: number };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

// No se exporta: en un archivo "use server", todo lo exportado se puede llamar desde el navegador.
function falla(funcion: string, error: { message: string; code?: string }): ResultadoFormulario {
  const codigo = codigoErrorFormulario(error.message);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return { error: mensajeErrorFormulario(error.message), ...(codigo ? { codigo } : {}) };
}

// datos: { afiliadoId, medicamentos, archivos } con los archivos ya subidos por el navegador.
export async function enviarFormulario(datos: unknown): Promise<ResultadoFormulario> {
  // Sin sesión, exigirCoberturas() redirige al login y quien cargaba pierde lo escrito:
  // acá se contesta con un error común y la pantalla conserva todo.
  const { data: sesion } = await (await createClient()).auth.getClaims();
  if (!sesion?.claims?.sub) return { error: TEXTOS_FORMULARIO.sesionVencida, codigo: "sesion_vencida" };
  const usuario = await exigirCoberturas();
  const v = validarEnvio(datos, usuario.id, { exigirDosisNumerica: true });
  if (!v.ok) return { error: v.error, codigo: v.codigo, ...(v.indice === undefined ? {} : { indice: v.indice }) };

  const supabase = await createClient();
  const { data: solicitudId, error } = await supabase.rpc("cob_enviar_formulario", {
    p_afiliado_id: v.datos.p_afiliado_id,
    p_medicamentos: v.datos.p_medicamentos,
    p_archivos: v.datos.p_archivos,
  });
  if (error) return falla("cob_enviar_formulario", error);
  // Aviso a los médicos con el portal cerrado. Va aparte: si falla, el envío ya está hecho.
  if (esId(solicitudId)) {
    after(async () => {
      try {
        await enviarPushFormulario(await createClient(), solicitudId, "nuevo");
      } catch {
        console.error("push: fallo inesperado al avisar de un formulario");
      }
    });
  }
  // El mensaje va por una marca simple en la dirección: sin datos de salud.
  redirect(`/coberturas/afiliados/${v.datos.p_afiliado_id}?enviado=1`);
}

export async function cancelarFormulario(solicitudId: number): Promise<ResultadoFormulario> {
  await exigirCoberturas();
  if (!esId(solicitudId)) return { error: ERRORES_FORMULARIOS.datos_invalidos };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_cancelar_formulario", { p_id: solicitudId });
  if (error) return falla("cob_cancelar_formulario", error);
  refresh();
  return { ok: true };
}
