"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import {
  codigoDeError,
  MINIMO_APERTURA,
  MINIMO_MENSAJE,
  validarTexto,
} from "@/lib/consultas/formato";
import { ERROR_GENERICO, ERRORES_CONSULTA } from "@/lib/consultas/textos";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";

// Quién puede hacer qué lo decide la base (las funciones abrir_consulta,
// enviar_mensaje_consulta y marcar_consulta_leida). Acá se verifica la
// sesión, se revisan los datos y se traduce el error para la persona.
// Nunca se loguea el texto de un mensaje: solo ids y códigos de error.

export type Resultado = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_CONSULTA);

function traducir(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeError(error.message, CODIGOS);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_CONSULTA[codigo] : ERROR_GENERICO;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

// Abre una consulta y lleva al chat recién creado.
export async function abrirConsulta(herramientaId: number | null, texto: string): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_CONSULTA.no_autorizado };
  if (typeof texto !== "string") return { error: ERROR_GENERICO };

  const problema = validarTexto(texto, MINIMO_APERTURA);
  if (problema) return { error: ERRORES_CONSULTA[problema] };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("abrir_consulta", {
    p_herramienta_id: esId(herramientaId) ? herramientaId : null,
    p_texto: texto,
  });
  if (error) return { error: traducir("abrir_consulta", error) };

  redirect(`/consultas/${Number(data)}`);
}

// Suma un mensaje a una consulta (sirve para el empleado y para los admins).
// Con `adjunto`, el archivo ya está en Storage (F4 de Baltazar) y el texto
// puede ir vacío; la base controla que sea de esta consulta.
export async function enviarMensajeConsulta(reporteId: number, texto: string, adjunto?: AdjuntoSubido): Promise<Resultado> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_CONSULTA.no_autorizado };
  if (!esId(reporteId) || typeof texto !== "string") return { error: ERROR_GENERICO };
  if (adjunto !== undefined && !esAdjuntoSubido(adjunto)) return { error: ERRORES_CONSULTA.adjunto_invalido };

  const problema = validarTexto(texto, MINIMO_MENSAJE);
  if (problema && !(adjunto && problema === "texto_vacio")) return { error: ERRORES_CONSULTA[problema] };

  const supabase = await createClient();
  const { error } = await supabase.rpc("enviar_mensaje_consulta", {
    p_reporte_id: reporteId,
    p_texto: texto,
    ...(adjunto ? { p_adjunto_ruta: adjunto.ruta, p_adjunto_nombre: adjunto.nombre, p_adjunto_mime: adjunto.mime } : {}),
  });
  if (error) return { error: traducir("enviar_mensaje_consulta", error) };

  // Que la página (y el número del menú) se vuelvan a armar con el mensaje nuevo.
  refresh();
  return { ok: true };
}

// El dueño avisa que leyó. Si no es el dueño, la base no hace nada.
export async function marcarConsultaLeida(reporteId: number): Promise<void> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !esId(reporteId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_consulta_leida", { p_reporte_id: reporteId });
  if (error) {
    console.error("marcar_consulta_leida falló:", reporteId, error.code ?? "sin código");
    return;
  }
  refresh();
}
