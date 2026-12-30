"use server";

import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getPermiso } from "@/lib/permisos-horas";
import {
  ERROR_DATOS_PERMISO,
  agregarComprobanteComun,
  avisarPushPermiso,
  crearPermiso,
  esIdPermiso,
  refrescarPermisos,
  traducirErrorPermiso,
  type DatosPedidoPermiso,
  type ResultadoPermiso,
} from "@/lib/permisos-horas/servidor";
import { ERRORES_PERMISOS } from "@/lib/permisos-horas/textos";
import { createClient } from "@/lib/supabase/server";

// Acciones del empleado sobre SUS permisos. Los archivos ya los subió el
// navegador al bucket con su sesión: acá llegan [{ruta, nombre, mime}].

export async function pedirPermiso(datos: DatosPedidoPermiso): Promise<ResultadoPermiso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_PERMISOS.no_autorizado };
  if (typeof datos !== "object" || datos === null) return ERROR_DATOS_PERMISO;
  return crearPermiso(datos, null, usuario.id);
}

export async function agregarComprobante(id: number, archivos: unknown): Promise<ResultadoPermiso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_PERMISOS.no_autorizado };
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;

  // Solo el dueño usa esta acción: se comprueba con su propia sesión.
  if (!(await getPermiso(id, { soloDe: usuario.id }))) return { error: ERRORES_PERMISOS.permiso_no_encontrado };

  const r = await agregarComprobanteComun(id, archivos, usuario.id);
  if (!r.ok) return r;

  avisarPushPermiso(id, true);
  refrescarPermisos(id);
  return { ok: true, id };
}

export async function cancelarMiPermiso(id: number): Promise<ResultadoPermiso> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_PERMISOS.no_autorizado };
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;

  // La RPC deja a un admin cancelar ajenos: acá solo lo propio.
  if (!(await getPermiso(id, { soloDe: usuario.id }))) return { error: ERRORES_PERMISOS.permiso_no_encontrado };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_permiso_horas", { p_id: id, p_motivo: null });
  if (error) return { error: traducirErrorPermiso("cancelar_permiso_horas", error) };

  refrescarPermisos(id);
  return { ok: true, id };
}
