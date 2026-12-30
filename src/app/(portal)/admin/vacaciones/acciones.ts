"use server";

import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hoyEnZona } from "@/lib/presencia/fechas";
import {
  ERROR_DATOS_VACACIONES,
  avisarPushVacaciones,
  errorDeBase,
  esIdPedido,
  esUuid,
  refrescarVacaciones,
  type ResultadoVacaciones,
} from "@/lib/vacaciones/servidor";
import { ERRORES_VACACIONES } from "@/lib/vacaciones/textos";
import {
  esAnioValido,
  sonDiasTrabajadosValidos,
  validarAjuste,
  validarIngreso,
  validarMotivoVacaciones,
  validarPedido,
  validarResolucion,
} from "@/lib/vacaciones/validar";

// Acciones de los administradores. Cada una arranca con exigirAdmin(); la base
// controla además que sea admin activo y que nadie resuelva ni ajuste lo propio.

export async function resolverVacaciones(id: number, estado: "aprobada" | "rechazada", motivo?: string): Promise<ResultadoVacaciones> {
  await exigirAdmin();
  if (!esIdPedido(id)) return ERROR_DATOS_VACACIONES;
  const decision = validarResolucion({ estado, motivo });
  if (!decision.ok) return { error: decision.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolver_vacaciones", {
    p_id: id,
    p_estado: decision.datos.estado,
    p_motivo: decision.datos.motivo,
  });
  if (error) return errorDeBase("resolver_vacaciones", error);

  avisarPushVacaciones(id, false); // nadie resuelve lo propio: el aviso es para el dueño
  refrescarVacaciones();
  return { ok: true, id };
}

// Sobre un pedido ajeno, con motivo y aviso al dueño. Sobre el propio vale como
// dueño: solo pendiente, sin motivo obligatorio y sin push.
export async function cancelarVacaciones(id: number, motivo?: string): Promise<ResultadoVacaciones> {
  const admin = await exigirAdmin();
  if (!esIdPedido(id)) return ERROR_DATOS_VACACIONES;

  const supabase = await createClient();
  const pedido = await supabase.from("vacaciones_pedidos").select("perfil_id").eq("id", id).maybeSingle();
  if (pedido.error) return errorDeBase("cancelar_vacaciones", pedido.error);
  if (!pedido.data) return { error: ERRORES_VACACIONES.pedido_no_encontrado };
  const propio = pedido.data.perfil_id === admin.id;
  const texto = validarMotivoVacaciones(motivo, !propio);
  if (!texto.ok) return { error: texto.error };

  const { error } = await supabase.rpc("cancelar_vacaciones", { p_id: id, p_motivo: texto.datos });
  if (error) return errorDeBase("cancelar_vacaciones", error);

  if (!propio) avisarPushVacaciones(id, false);
  refrescarVacaciones();
  return { ok: true, id };
}

// Vacaciones ya acordadas por fuera: quedan aprobadas. Si es la propia, la base
// la toma como un pedido común (pendiente, desde hoy) y la resuelve otro.
export async function cargarVacacionesPorOtro(datos: {
  perfilId: string;
  desde: string;
  hasta: string;
  observaciones?: string;
}): Promise<ResultadoVacaciones> {
  const admin = await exigirAdmin();
  if (typeof datos !== "object" || datos === null || !esUuid(datos.perfilId)) return ERROR_DATOS_VACACIONES;
  const propio = datos.perfilId === admin.id;
  const pedido = validarPedido(datos, hoyEnZona(new Date()), { porOtro: !propio });
  if (!pedido.ok) return { error: pedido.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pedir_vacaciones", {
    p_perfil: datos.perfilId,
    p_desde: pedido.datos.desde,
    p_hasta: pedido.datos.hasta,
    p_observaciones: pedido.datos.observaciones,
  });
  if (error) return errorDeBase("pedir_vacaciones", error);

  const id = Number(data);
  refrescarVacaciones();
  if (!esIdPedido(id)) return { ok: true };
  avisarPushVacaciones(id, propio);
  return { ok: true, id };
}

export async function guardarIngreso(perfilId: string, fecha: string): Promise<ResultadoVacaciones> {
  await exigirAdmin();
  if (!esUuid(perfilId)) return ERROR_DATOS_VACACIONES;
  const ingreso = validarIngreso(fecha, hoyEnZona(new Date()));
  if (!ingreso.ok) return { error: ingreso.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_ingreso_vacaciones", { p_perfil: perfilId, p_fecha: ingreso.datos });
  if (error) return errorDeBase("guardar_ingreso_vacaciones", error);

  refrescarVacaciones();
  return { ok: true };
}

// Convenio 108/75: suma los domingos. La base exige la fecha de ingreso ya cargada.
export async function guardarConvenio(perfilId: string, convenio: boolean): Promise<ResultadoVacaciones> {
  await exigirAdmin();
  if (!esUuid(perfilId)) return ERROR_DATOS_VACACIONES;
  if (typeof convenio !== "boolean") return { error: ERRORES_VACACIONES.convenio_invalido };

  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_convenio_vacaciones", { p_perfil: perfilId, p_convenio: convenio });
  if (error) return errorDeBase("guardar_convenio_vacaciones", error);

  refrescarVacaciones();
  return { ok: true };
}

// `dias` null vuelve al cálculo del portal.
export async function guardarDiasTrabajados(perfilId: string, anio: number, dias: number | null): Promise<ResultadoVacaciones> {
  await exigirAdmin();
  if (!esUuid(perfilId)) return ERROR_DATOS_VACACIONES;
  if (!esAnioValido(anio)) return { error: ERRORES_VACACIONES.anio_invalido };
  if (!sonDiasTrabajadosValidos(dias)) return { error: ERRORES_VACACIONES.dias_invalidos };

  const supabase = await createClient();
  const { error } = await supabase.rpc("guardar_dias_trabajados_vacaciones", { p_perfil: perfilId, p_anio: anio, p_dias: dias });
  if (error) return errorDeBase("guardar_dias_trabajados_vacaciones", error);

  refrescarVacaciones();
  return { ok: true };
}

// Devuelve el id del ajuste. Sin timbre ni push.
export async function ajustarVacaciones(datos: {
  perfilId: string;
  anio: number;
  dias: number;
  motivo: string;
}): Promise<ResultadoVacaciones> {
  await exigirAdmin();
  if (typeof datos !== "object" || datos === null || !esUuid(datos.perfilId)) return ERROR_DATOS_VACACIONES;
  const ajuste = validarAjuste(datos);
  if (!ajuste.ok) return { error: ajuste.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("ajustar_vacaciones", {
    p_perfil: datos.perfilId,
    p_anio: ajuste.datos.anio,
    p_dias: ajuste.datos.dias,
    p_motivo: ajuste.datos.motivo,
  });
  if (error) return errorDeBase("ajustar_vacaciones", error);

  const id = Number(data);
  refrescarVacaciones();
  return esIdPedido(id) ? { ok: true, id } : { ok: true };
}
