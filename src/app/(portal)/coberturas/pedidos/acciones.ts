"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { exigirCoberturas } from "@/lib/auth";
import {
  codigoDeErrorPedido,
  mensajeDeErrorPedido,
} from "@/lib/coberturas/pedidos-textos";
import {
  validarAcuerdoMedico,
  validarAdjudicacion,
  validarCambioEstado,
  validarCotizacion,
  validarDispensa,
  validarNuevoPedido,
  validarObservacionesPedido,
  validarReparto,
  validarSeguimiento,
} from "@/lib/coberturas/pedidos-validar";
import { ERROR_GENERICO } from "@/lib/coberturas/textos";
import { hoyAR } from "@/lib/novedades/fechas";
import { createClient } from "@/lib/supabase/server";

// Acciones de pedidos de Coberturas especiales (datos de salud).
// Todas arrancan con exigirCoberturas(), validan con las funciones puras de
// pedidos-validar.ts y llaman a las RPC cob_*, que vuelven a controlar todo.
// Nunca se exportan helpers internos y nunca se loguean datos ni nombres.

export type ResultadoAccion = { ok?: boolean; error?: string; id?: number };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

function traducirError(funcion: string, error: { message: string; code?: string }): string {
  const codigo = codigoDeErrorPedido(error.message);
  if (!codigo) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return mensajeDeErrorPedido(error.message);
}

export async function crearPedido(
  datos: Parameters<typeof validarNuevoPedido>[0],
  opciones?: { redirigir?: boolean },
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  const v = validarNuevoPedido(datos, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_crear_pedido", { p_datos: v.datos });
  if (error) return { error: traducirError("cob_crear_pedido", error) };

  const id = typeof data === "object" && data !== null ? (data as { id?: unknown }).id : null;
  if (!esId(id)) return { error: ERROR_GENERICO };
  if (opciones?.redirigir === false) {
    refresh();
    return { ok: true, id };
  }
  redirect(`/coberturas/pedidos/${id}`);
}

export async function guardarCotizacion(
  pedidoId: number,
  datos: Parameters<typeof validarCotizacion>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarCotizacion(datos);
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_guardar_cotizacion", {
    p_pedido_id: pedidoId,
    p_datos: v.datos,
  });
  if (error) return { error: traducirError("cob_guardar_cotizacion", error) };
  refresh();
  return { ok: true };
}

export async function adjudicarPedido(
  pedidoId: number,
  datos: Parameters<typeof validarAdjudicacion>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  // El control obligatorio de motivo según la mínima oferta completa lo vuelve
  // a verificar SQL atómicamente bajo bloqueo del pedido.
  const v = validarAdjudicacion(datos, false, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_adjudicar", {
    p_pedido_id: pedidoId,
    p_datos: v.datos,
  });
  if (error) return { error: traducirError("cob_adjudicar", error) };
  refresh();
  return { ok: true };
}

export async function acordarConMedico(
  pedidoId: number,
  datos: Parameters<typeof validarAcuerdoMedico>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarAcuerdoMedico(datos, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_acordar_con_medico", {
    p_pedido_id: pedidoId,
    p_datos: v.datos,
  });
  if (error) return { error: traducirError("cob_acordar_con_medico", error) };
  refresh();
  return { ok: true };
}

export async function repartirAdjudicacion(
  pedidoId: number,
  datos: Parameters<typeof validarReparto>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarReparto(datos, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_repartir_adjudicacion", {
    p_pedido_id: pedidoId,
    p_datos: v.datos,
  });
  if (error) return { error: traducirError("cob_repartir_adjudicacion", error) };
  refresh();
  return { ok: true };
}

export async function cambiarEstadoPedido(
  pedidoId: number,
  datos: Parameters<typeof validarCambioEstado>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarCambioEstado(datos, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_cambiar_estado", {
    p_pedido_id: pedidoId,
    p_estado: v.datos.estado,
    p_motivo: v.datos.motivo,
    p_fecha: v.datos.fecha,
  });
  if (error) return { error: traducirError("cob_cambiar_estado", error) };
  refresh();
  return { ok: true };
}

export async function registrarDispensaPedido(
  pedidoId: number,
  datos: Parameters<typeof validarDispensa>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarDispensa(datos, hoyAR());
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_registrar_dispensa", {
    p_pedido_id: pedidoId,
    p_fecha: v.datos.fecha,
    p_lugar_entrega: v.datos.lugarEntrega,
    p_observaciones: v.datos.observaciones,
  });
  if (error) return { error: traducirError("cob_registrar_dispensa", error) };
  refresh();
  return { ok: true };
}

export async function actualizarSeguimientoPedido(
  pedidoId: number,
  datos: Parameters<typeof validarSeguimiento>[0],
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarSeguimiento(datos);
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_actualizar_seguimiento", {
    p_pedido_id: pedidoId,
    p_datos: v.datos,
  });
  if (error) return { error: traducirError("cob_actualizar_seguimiento", error) };
  refresh();
  return { ok: true };
}

export async function guardarObservacionesPedido(
  pedidoId: number,
  observaciones: string,
): Promise<ResultadoAccion> {
  await exigirCoberturas();
  if (!esId(pedidoId)) return { error: ERROR_GENERICO };
  const v = validarObservacionesPedido(observaciones);
  if (!v.ok) return { error: v.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cob_guardar_observaciones_pedido", {
    p_pedido_id: pedidoId,
    p_observaciones: v.datos,
  });
  if (error) return { error: traducirError("cob_guardar_observaciones_pedido", error) };
  refresh();
  return { ok: true };
}
