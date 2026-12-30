"use server";

import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirConsultasExternos } from "@/lib/auth";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";
import { textoErrorExterno, codigoErrorExterno } from "@/lib/externos/estado";
import {
  validarAsunto,
  validarMensajeExterno,
  validarMotivoReapertura,
  validarNombreExpediente,
  validarResumenExpediente,
} from "@/lib/externos/validaciones";

export type ResultadoAccionInterna = { ok?: boolean; id?: number; error?: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

function registrarError(funcion: string, message: string | undefined, code?: string): string {
  const conocido = codigoErrorExterno(message);
  if (conocido === "desconocido") {
    console.error(`${funcion}:`, code ?? "sin_codigo");
  }
  return textoErrorExterno(message);
}

export async function abrirConsultaInternoAccion(datos: {
  externoId: number;
  asunto: string;
  texto: string;
}): Promise<ResultadoAccionInterna> {
  await exigirConsultasExternos();
  if (!esId(datos.externoId)) return { error: "Elegí una organización externa válida." };

  const rAsunto = validarAsunto(datos.asunto ?? "");
  if ("error" in rAsunto) return { error: rAsunto.error };
  const rTexto = validarMensajeExterno(datos.texto ?? "", false);
  if ("error" in rTexto) return { error: rTexto.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("abrir_consulta_externa", {
    p_externo_id: datos.externoId,
    p_asunto: rAsunto.valor,
    p_texto: rTexto.valor,
  });
  if (error) return { error: registrarError("abrir_consulta_externa(int)", error.message, error.code) };

  const id = Number(data);
  revalidatePath("/consultas-externas");
  revalidatePath("/externo");
  return { ok: true, id: esId(id) ? id : undefined };
}

export async function enviarMensajeInternoAccion(
  consultaId: number,
  texto: string,
  adjunto?: AdjuntoSubido,
): Promise<ResultadoAccionInterna> {
  await exigirConsultasExternos();
  if (!esId(consultaId) || typeof texto !== "string") return { error: "Datos inválidos." };
  if (adjunto !== undefined && !esAdjuntoSubido(adjunto)) {
    return { error: "El archivo no es válido. Usá JPG, PNG, WebP o PDF." };
  }
  const rTexto = validarMensajeExterno(texto, adjunto !== undefined);
  if ("error" in rTexto) return { error: rTexto.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("enviar_mensaje_consulta_externa", {
    p_id: consultaId,
    p_texto: rTexto.valor,
    ...(adjunto
      ? { p_adjunto_ruta: adjunto.ruta, p_adjunto_nombre: adjunto.nombre, p_adjunto_mime: adjunto.mime }
      : {}),
  });
  if (error) return { error: registrarError("enviar_mensaje_consulta_externa(int)", error.message, error.code) };

  revalidatePath("/consultas-externas");
  revalidatePath(`/consultas-externas/${consultaId}`);
  revalidatePath("/externo");
  revalidatePath(`/externo/${consultaId}`);
  refresh();
  return { ok: true };
}

export async function marcarConsultaLeidaInternoAccion(consultaId: number): Promise<void> {
  await exigirConsultasExternos();
  if (!esId(consultaId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_consulta_externa_leida", { p_id: consultaId });
  if (error) {
    console.error("marcar_consulta_externa_leida(int):", error.code ?? "sin_codigo");
    return;
  }
  refresh();
}

export async function finalizarConsultaExternaAccion(datos: {
  consultaId: number;
  nombreExpediente: string;
  resumen: string;
}): Promise<ResultadoAccionInterna> {
  await exigirConsultasExternos();
  if (!esId(datos.consultaId)) return { error: "Consulta inválida." };

  const rNombre = validarNombreExpediente(datos.nombreExpediente ?? "");
  if ("error" in rNombre) return { error: rNombre.error };
  const rResumen = validarResumenExpediente(datos.resumen ?? "");
  if ("error" in rResumen) return { error: rResumen.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("finalizar_consulta_externa", {
    p_id: datos.consultaId,
    p_nombre: rNombre.valor,
    p_resumen: rResumen.valor,
  });
  if (error) return { error: registrarError("finalizar_consulta_externa", error.message, error.code) };

  revalidatePath("/consultas-externas");
  revalidatePath(`/consultas-externas/${datos.consultaId}`);
  revalidatePath("/externo");
  revalidatePath(`/externo/${datos.consultaId}`);
  refresh();
  return { ok: true };
}

export async function reabrirConsultaExternaAccion(datos: {
  consultaId: number;
  motivo: string;
}): Promise<ResultadoAccionInterna> {
  await exigirConsultasExternos();
  if (!esId(datos.consultaId)) return { error: "Consulta inválida." };

  const rMotivo = validarMotivoReapertura(datos.motivo ?? "");
  if ("error" in rMotivo) return { error: rMotivo.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reabrir_consulta_externa", {
    p_id: datos.consultaId,
    p_motivo: rMotivo.valor,
  });
  if (error) return { error: registrarError("reabrir_consulta_externa", error.message, error.code) };

  revalidatePath("/consultas-externas");
  revalidatePath(`/consultas-externas/${datos.consultaId}`);
  revalidatePath("/externo");
  revalidatePath(`/externo/${datos.consultaId}`);
  refresh();
  return { ok: true };
}
