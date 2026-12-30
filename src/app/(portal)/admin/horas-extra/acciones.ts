"use server";

import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";
import { MINIMO_MENSAJE, validarTexto } from "@/lib/consultas/formato";
import {
  LIMITES_HORAS_EXTRA,
  largoTexto,
  limpiarTexto,
  validarMotivoCliente,
} from "@/lib/horas-extra/calculos";
import { ERRORES_HORAS_EXTRA, ERROR_GENERICO_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import { enviarPushHoraExtraAUsuario } from "@/lib/push/enviar";
import type { TipoPushHoraExtra } from "@/lib/push/validar";

export type ResultadoAdminHoraExtra = { ok?: boolean; error?: string };

const CODIGOS = Object.keys(ERRORES_HORAS_EXTRA);

function traducirError(funcion: string, error: { message: string; code?: string }): string {
  const codigo = CODIGOS.find((c) => error.message.includes(c));
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_HORAS_EXTRA[codigo] : ERROR_GENERICO_HORAS_EXTRA;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

async function perfilDueno(id: number): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("horas_extra").select("perfil_id").eq("id", id).maybeSingle();
  return typeof data?.perfil_id === "string" ? data.perfil_id : null;
}

function notificarUsuarioPush(
  id: number,
  perfilId: string | null,
  tipo: Extract<TipoPushHoraExtra, "aprobada" | "rechazada" | "reabierta" | "anulada">,
  detalle: string,
) {
  if (!perfilId) return;
  after(async () => {
    try {
      const sb = await createClient();
      await enviarPushHoraExtraAUsuario(sb, perfilId, { id, tipo, detalle });
    } catch {
      console.error("push: fallo inesperado al notificar usuario");
    }
  });
}

export async function resolverHoraExtraAccion(
  id: number,
  decision: "aprobada" | "rechazada",
  motivo: string,
): Promise<ResultadoAdminHoraExtra> {
  await exigirAdmin();
  if (!esId(id) || (decision !== "aprobada" && decision !== "rechazada")) {
    return { error: ERROR_GENERICO_HORAS_EXTRA };
  }

  const limpio = limpiarTexto(motivo);
  if (decision === "rechazada") {
    const problema = validarMotivoCliente(limpio);
    if (problema) return { error: problema };
  } else if (largoTexto(limpio) > LIMITES_HORAS_EXTRA.motivoMax) {
    return { error: ERRORES_HORAS_EXTRA.motivo_largo };
  }

  const duenoId = await perfilDueno(id);
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolver_hora_extra", {
    p_id: id,
    p_decision: decision,
    p_motivo: limpio || null,
  });
  if (error) return { error: traducirError("resolver_hora_extra", error) };

  notificarUsuarioPush(
    id,
    duenoId,
    decision,
    decision === "aprobada"
      ? `Tu pedido #${id} fue aprobado. Cuando termines, cargá qué hiciste realmente.`
      : `Tu pedido #${id} fue rechazado. Abrí el portal para ver el motivo.`,
  );

  revalidatePath("/admin/horas-extra");
  revalidatePath(`/admin/horas-extra/${id}`);
  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath(`/mi-jornada/horas-extra/${id}`);
  refresh();
  return { ok: true };
}

export async function reabrirRendicionAccion(id: number, motivo: string): Promise<ResultadoAdminHoraExtra> {
  await exigirAdmin();
  if (!esId(id)) return { error: ERROR_GENERICO_HORAS_EXTRA };

  const problema = validarMotivoCliente(motivo);
  if (problema) return { error: problema };

  const duenoId = await perfilDueno(id);
  const supabase = await createClient();
  const { error } = await supabase.rpc("reabrir_rendicion_hora_extra", {
    p_id: id,
    p_motivo: limpiarTexto(motivo),
  });
  if (error) return { error: traducirError("reabrir_rendicion_hora_extra", error) };

  notificarUsuarioPush(
    id,
    duenoId,
    "reabierta",
    `Administración reabrió la rendición de tu pedido #${id}. Revisá el detalle.`,
  );

  revalidatePath("/admin/horas-extra");
  revalidatePath(`/admin/horas-extra/${id}`);
  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath(`/mi-jornada/horas-extra/${id}`);
  refresh();
  return { ok: true };
}

export async function anularHoraExtraAccion(id: number, motivo: string): Promise<ResultadoAdminHoraExtra> {
  await exigirAdmin();
  if (!esId(id)) return { error: ERROR_GENERICO_HORAS_EXTRA };

  const problema = validarMotivoCliente(motivo);
  if (problema) return { error: problema };

  const duenoId = await perfilDueno(id);
  const supabase = await createClient();
  const { error } = await supabase.rpc("anular_hora_extra", {
    p_id: id,
    p_motivo: limpiarTexto(motivo),
  });
  if (error) return { error: traducirError("anular_hora_extra", error) };

  notificarUsuarioPush(
    id,
    duenoId,
    "anulada",
    `Tu pedido de horas extra #${id} fue anulado por administración.`,
  );

  revalidatePath("/admin/horas-extra");
  revalidatePath(`/admin/horas-extra/${id}`);
  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath(`/mi-jornada/horas-extra/${id}`);
  refresh();
  return { ok: true };
}

export async function enviarMensajeHoraExtraAdminAccion(
  horaExtraId: number,
  texto: string,
  adjunto?: AdjuntoSubido,
): Promise<{ ok?: boolean; error?: string }> {
  await exigirAdmin();
  if (!esId(horaExtraId) || typeof texto !== "string") return { error: ERROR_GENERICO_HORAS_EXTRA };
  if (adjunto !== undefined && !esAdjuntoSubido(adjunto)) return { error: ERRORES_HORAS_EXTRA.adjunto_invalido };

  const problema = validarTexto(texto, MINIMO_MENSAJE);
  if (problema && !(adjunto && problema === "texto_vacio")) {
    return { error: ERRORES_HORAS_EXTRA[problema] ?? ERROR_GENERICO_HORAS_EXTRA };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("enviar_mensaje_hora_extra", {
    p_hora_extra_id: horaExtraId,
    p_texto: texto,
    ...(adjunto ? { p_adjunto_ruta: adjunto.ruta, p_adjunto_nombre: adjunto.nombre, p_adjunto_mime: adjunto.mime } : {}),
  });
  if (error) return { error: traducirError("enviar_mensaje_hora_extra", error) };

  revalidatePath(`/admin/horas-extra/${horaExtraId}`);
  revalidatePath(`/mi-jornada/horas-extra/${horaExtraId}`);
  refresh();
  return { ok: true };
}

export async function marcarHoraExtraLeidaAdminAccion(horaExtraId: number): Promise<void> {
  await exigirAdmin();
  if (!esId(horaExtraId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_hora_extra_leida", { p_hora_extra_id: horaExtraId });
  if (error) {
    console.error("marcar_hora_extra_leida admin falló:", horaExtraId, error.code ?? "sin código");
    return;
  }
  refresh();
}
