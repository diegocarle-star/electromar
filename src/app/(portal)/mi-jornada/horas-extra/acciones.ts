"use server";

import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { esAdjuntoSubido } from "@/lib/chat/adjuntos";
import type { AdjuntoSubido } from "@/lib/chat/tipos";
import { MINIMO_MENSAJE, validarTexto } from "@/lib/consultas/formato";
import {
  calcularFranja,
  formatoDuracionMin,
  limpiarTexto,
  validarPedidoCliente,
  validarRendicionCliente,
} from "@/lib/horas-extra/calculos";
import { ERRORES_HORAS_EXTRA, ERROR_GENERICO_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import { fechaCorta } from "@/lib/novedades/fechas";
import { enviarPushHoraExtraAAdmins } from "@/lib/push/enviar";

export type ResultadoHoraExtra = { ok?: boolean; id?: number; error?: string };

const CODIGOS = Object.keys(ERRORES_HORAS_EXTRA);

function traducirError(funcion: string, error: { message: string; code?: string }): string {
  const codigo = CODIGOS.find((c) => error.message.includes(c));
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return codigo ? ERRORES_HORAS_EXTRA[codigo] : ERROR_GENERICO_HORAS_EXTRA;
}

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export async function crearHoraExtraAccion(datos: {
  fecha: string;
  horaDesde: string;
  horaHasta: string;
  tarea: string;
}): Promise<ResultadoHoraExtra> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_HORAS_EXTRA.no_autorizado };

  const problema = validarPedidoCliente(datos);
  if (problema) return { error: problema };

  const franja = calcularFranja(datos.horaDesde, datos.horaHasta);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("crear_hora_extra", {
    p_fecha: datos.fecha,
    p_hora_desde: datos.horaDesde,
    p_hora_hasta: datos.horaHasta,
    p_tarea: limpiarTexto(datos.tarea),
    p_solicitado_por: null,
    p_observaciones: null,
  });

  if (error) return { error: traducirError("crear_hora_extra", error) };

  const id = Number(data);
  if (esId(id)) {
    const detalle = `${usuario.nombre} · ${fechaCorta(datos.fecha)} (${formatoDuracionMin(franja.duracionMin)})`;
    after(async () => {
      try {
        const sb = await createClient();
        await enviarPushHoraExtraAAdmins(sb, {
          id,
          tipo: "nueva",
          detalle,
          esAdminAutor: usuario.esAdmin,
        });
      } catch {
        console.error("push: fallo inesperado al avisar pedido de horas extra");
      }
    });
  }

  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath("/admin/horas-extra");
  revalidatePath("/");
  refresh();
  return { ok: true, id: esId(id) ? id : undefined };
}

export async function cancelarHoraExtraAccion(id: number): Promise<ResultadoHoraExtra> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_HORAS_EXTRA.no_autorizado };
  if (!esId(id)) return { error: ERROR_GENERICO_HORAS_EXTRA };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_hora_extra", { p_id: id });
  if (error) return { error: traducirError("cancelar_hora_extra", error) };

  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath(`/mi-jornada/horas-extra/${id}`);
  revalidatePath("/admin/horas-extra");
  revalidatePath(`/admin/horas-extra/${id}`);
  refresh();
  return { ok: true };
}

export async function rendirHoraExtraAccion(id: number, rendicion: string): Promise<ResultadoHoraExtra> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_HORAS_EXTRA.no_autorizado };
  if (!esId(id)) return { error: ERROR_GENERICO_HORAS_EXTRA };

  const problema = validarRendicionCliente(rendicion);
  if (problema) return { error: problema };

  const supabase = await createClient();
  const { error } = await supabase.rpc("rendir_hora_extra", {
    p_id: id,
    p_rendicion: limpiarTexto(rendicion),
  });
  if (error) return { error: traducirError("rendir_hora_extra", error) };

  after(async () => {
    try {
      const sb = await createClient();
      await enviarPushHoraExtraAAdmins(sb, {
        id,
        tipo: "rendida",
        detalle: `${usuario.nombre} cargó lo que hizo en su pedido #${id}.`,
        esAdminAutor: usuario.esAdmin,
      });
    } catch {
      console.error("push: fallo inesperado al avisar rendición de horas extra");
    }
  });

  revalidatePath("/mi-jornada/horas-extra");
  revalidatePath(`/mi-jornada/horas-extra/${id}`);
  revalidatePath("/admin/horas-extra");
  revalidatePath(`/admin/horas-extra/${id}`);
  refresh();
  return { ok: true };
}

export async function enviarMensajeHoraExtraAccion(
  horaExtraId: number,
  texto: string,
  adjunto?: AdjuntoSubido,
): Promise<{ ok?: boolean; error?: string }> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_HORAS_EXTRA.no_autorizado };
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

  revalidatePath(`/mi-jornada/horas-extra/${horaExtraId}`);
  revalidatePath(`/admin/horas-extra/${horaExtraId}`);
  refresh();
  return { ok: true };
}

export async function marcarHoraExtraLeidaAccion(horaExtraId: number): Promise<void> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo || !esId(horaExtraId)) return;

  const supabase = await createClient();
  const { error } = await supabase.rpc("marcar_hora_extra_leida", { p_hora_extra_id: horaExtraId });
  if (error) {
    console.error("marcar_hora_extra_leida falló:", horaExtraId, error.code ?? "sin código");
    return;
  }
  refresh();
}
