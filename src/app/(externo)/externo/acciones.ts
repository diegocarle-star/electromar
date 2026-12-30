"use server";

import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirExterno } from "@/lib/auth";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";
import { codigoErrorExterno, textoErrorExterno } from "@/lib/externos/estado";
import { TEXTOS_EXTERNOS, VERSION_AVISO_EXTERNO } from "@/lib/externos/textos";
import { validarAsunto, validarMensajeExterno } from "@/lib/externos/validaciones";

export type ResultadoAccionExterna = { ok?: boolean; id?: number; error?: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

function registrarError(funcion: string, message: string | undefined, code?: string): string {
  const conocido = codigoErrorExterno(message);
  if (conocido === "desconocido") {
    console.error(`${funcion}:`, code ?? "sin_codigo");
  }
  return textoErrorExterno(message);
}

export async function aceptarPrivacidadExternaAccion(): Promise<ResultadoAccionExterna> {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo) {
    return { error: TEXTOS_EXTERNOS.privacidadTitulo };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("externo_acepta_privacidad", { p_version: VERSION_AVISO_EXTERNO });
  if (error) return { error: registrarError("externo_acepta_privacidad", error.message, error.code) };
  revalidatePath("/externo");
  refresh();
  return { ok: true };
}

export async function abrirConsultaDesdeExternoAccion(datos: {
  asunto: string;
  texto: string;
}): Promise<ResultadoAccionExterna> {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo || !usuario.externoId) {
    return { error: "Tu cuenta externa no está habilitada." };
  }
  const rAsunto = validarAsunto(datos.asunto ?? "");
  if ("error" in rAsunto) return { error: rAsunto.error };
  const rTexto = validarMensajeExterno(datos.texto ?? "", false);
  if ("error" in rTexto) return { error: rTexto.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("abrir_consulta_externa", {
    p_externo_id: usuario.externoId,
    p_asunto: rAsunto.valor,
    p_texto: rTexto.valor,
  });
  if (error) return { error: registrarError("abrir_consulta_externa", error.message, error.code) };

  const id = Number(data);
  revalidatePath("/externo");
  revalidatePath("/consultas-externas");
  return { ok: true, id: esId(id) ? id : undefined };
}

export async function enviarMensajeDesdeExternoAccion(
  consultaId: number,
  texto: string,
  adjunto?: AdjuntoSubido,
): Promise<ResultadoAccionExterna> {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo) {
    return { error: "Tu cuenta externa no está habilitada." };
  }
  if (!esId(consultaId) || typeof texto !== "string") {
    return { error: "Datos inválidos." };
  }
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
  if (error) return { error: registrarError("enviar_mensaje_consulta_externa", error.message, error.code) };

  revalidatePath("/externo");
  revalidatePath(`/externo/${consultaId}`);
  revalidatePath("/consultas-externas");
  revalidatePath(`/consultas-externas/${consultaId}`);
  refresh();
  return { ok: true };
}

export async function marcarConsultaLeidaExternoAccion(consultaId: number): Promise<void> {
  const usuario = await exigirExterno();
  if (!usuario.activo || !usuario.externoActivo || !esId(consultaId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_consulta_externa_leida", { p_id: consultaId });
  if (error) {
    console.error("marcar_consulta_externa_leida(ext):", error.code ?? "sin_codigo");
    return;
  }
  refresh();
}
