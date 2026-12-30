"use server";

import { exigirAdmin } from "@/lib/auth";
import { esUuid } from "@/lib/inasistencias/servidor";
import { validarMotivo } from "@/lib/inasistencias/validar";
import {
  ERROR_DATOS_PERMISO,
  agregarComprobanteComun,
  avisarPushPermiso,
  crearPermiso,
  esIdPermiso,
  perfilDePermiso,
  refrescarPermisos,
  traducirErrorPermiso,
  type DatosPedidoPermiso,
  type ResultadoPermiso,
} from "@/lib/permisos-horas/servidor";
import { ERRORES_PERMISOS } from "@/lib/permisos-horas/textos";
import { validarResolucionPermiso } from "@/lib/permisos-horas/validar";
import { createClient } from "@/lib/supabase/server";

// Acciones de los administradores. Cada una arranca con exigirAdmin(); la base
// controla además que sea admin activo y que nadie resuelva lo propio.

export async function cargarPermiso(datos: DatosPedidoPermiso & { perfilId: string }): Promise<ResultadoPermiso> {
  const admin = await exigirAdmin();
  if (typeof datos !== "object" || datos === null || !esUuid(datos.perfilId)) return ERROR_DATOS_PERMISO;
  return crearPermiso(datos, datos.perfilId, admin.id);
}

export async function resolverPermiso(
  id: number,
  estado: "aprobado" | "rechazado",
  motivo: string,
  esCambio = false,
): Promise<ResultadoPermiso> {
  await exigirAdmin();
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;
  const decision = validarResolucionPermiso({ estado, motivo, esCambio });
  if (!decision.ok) return { error: decision.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolver_permiso_horas", {
    p_id: id,
    p_estado: decision.datos.estado,
    p_motivo: decision.datos.motivo,
  });
  if (error) return { error: traducirErrorPermiso("resolver_permiso_horas", error) };

  avisarPushPermiso(id, false);
  refrescarPermisos(id);
  return { ok: true, id };
}

export async function pedirComprobante(id: number): Promise<ResultadoPermiso> {
  await exigirAdmin();
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;

  const supabase = await createClient();
  const { error } = await supabase.rpc("pedir_comprobante_permiso", { p_id: id });
  if (error) return { error: traducirErrorPermiso("pedir_comprobante_permiso", error) };

  avisarPushPermiso(id, false);
  refrescarPermisos(id);
  return { ok: true, id };
}

// Un admin cancela cualquier permiso ajeno, con motivo. El propio, con las
// reglas del dueño (lo controla la base) y avisa a los demás admins.
export async function cancelarPermiso(id: number, motivo: string): Promise<ResultadoPermiso> {
  const admin = await exigirAdmin();
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;

  const duenoId = await perfilDePermiso(id);
  if (!duenoId) return { error: ERRORES_PERMISOS.permiso_no_encontrado };
  const propio = duenoId === admin.id;
  const texto = validarMotivo(motivo, !propio);
  if (!texto.ok) return { error: texto.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_permiso_horas", { p_id: id, p_motivo: texto.datos });
  if (error) return { error: traducirErrorPermiso("cancelar_permiso_horas", error) };

  avisarPushPermiso(id, propio);
  refrescarPermisos(id);
  return { ok: true, id };
}

// Los archivos los subió el admin a su carpeta. Sin push: se ve en el detalle.
export async function agregarComprobanteAdmin(id: number, archivos: unknown): Promise<ResultadoPermiso> {
  const admin = await exigirAdmin();
  const r = await agregarComprobanteComun(id, archivos, admin.id);
  if (r.ok) refrescarPermisos(id);
  return r;
}
