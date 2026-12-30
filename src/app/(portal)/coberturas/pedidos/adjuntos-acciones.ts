"use server";

import { refresh } from "next/cache";
import { exigirCoberturas } from "@/lib/auth";
import {
  codigoErrorAdjuntoCob,
  ERRORES_ADJUNTOS_COB,
  esAdjuntoPedidoSubido,
  esRutaAdjuntoPedido,
  mensajeErrorAdjuntoCob,
  type AdjuntoPedidoSubido,
} from "@/lib/coberturas/adjuntos";
import { createClient } from "@/lib/supabase/server";

// Registro de adjuntos privados de Coberturas (Etapa 3, Tarea 3.3).
// Nunca exporta helpers internos y nunca loguea nombres de archivos ni rutas.

export type ResultadoAdjuntoPedido = { ok?: boolean; id?: string; error?: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export async function registrarAdjuntoPedido(
  pedidoId: number,
  adjunto: AdjuntoPedidoSubido,
): Promise<ResultadoAdjuntoPedido> {
  await exigirCoberturas();
  if (!esId(pedidoId) || !esAdjuntoPedidoSubido(adjunto) || !esRutaAdjuntoPedido(adjunto.ruta, pedidoId)) {
    return { error: ERRORES_ADJUNTOS_COB.adjunto_invalido };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_registrar_adjunto", {
    p_pedido_id: pedidoId,
    p_tipo: adjunto.tipo,
    p_ruta: adjunto.ruta,
    p_nombre: adjunto.nombre,
    p_mime: adjunto.mime,
    p_cotizacion_id: adjunto.cotizacionId,
  });

  if (error) {
    if (!codigoErrorAdjuntoCob(error.message)) {
      console.error("cob_registrar_adjunto falló:", error.code ?? "sin código");
    }
    return { error: mensajeErrorAdjuntoCob(error.message) };
  }

  refresh();
  return { ok: true, id: typeof data === "string" ? data : undefined };
}
