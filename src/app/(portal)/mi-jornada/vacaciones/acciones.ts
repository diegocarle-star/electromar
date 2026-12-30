"use server";

import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hoyEnZona } from "@/lib/presencia/fechas";
import {
  ERROR_DATOS_VACACIONES,
  avisarPushVacaciones,
  errorDeBase,
  esIdPedido,
  refrescarVacaciones,
  type ResultadoVacaciones,
} from "@/lib/vacaciones/servidor";
import { ERRORES_VACACIONES } from "@/lib/vacaciones/textos";
import { validarPedido } from "@/lib/vacaciones/validar";

// Acciones del empleado sobre SUS pedidos: la persona sale de la sesión (nunca
// del navegador) y la base controla dueño, fechas y saldo.

export async function pedirVacaciones(datos: { desde: string; hasta: string; observaciones?: string }): Promise<ResultadoVacaciones> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_VACACIONES.no_autorizado };
  const pedido = validarPedido(datos, hoyEnZona(new Date()), { porOtro: false });
  if (!pedido.ok) return { error: pedido.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pedir_vacaciones", {
    p_perfil: null,
    p_desde: pedido.datos.desde,
    p_hasta: pedido.datos.hasta,
    p_observaciones: pedido.datos.observaciones,
  });
  if (error) return errorDeBase("pedir_vacaciones", error);

  const id = Number(data);
  refrescarVacaciones();
  if (!esIdPedido(id)) return { ok: true };
  avisarPushVacaciones(id, true);
  return { ok: true, id };
}

// Sin push: quien cancela es el dueño.
export async function cancelarMisVacaciones(id: number): Promise<ResultadoVacaciones> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_VACACIONES.no_autorizado };
  if (!esIdPedido(id)) return ERROR_DATOS_VACACIONES;

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_vacaciones", { p_id: id, p_motivo: null });
  if (error) return errorDeBase("cancelar_vacaciones", error);

  refrescarVacaciones();
  return { ok: true, id };
}
