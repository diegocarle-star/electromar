"use server";

import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getInasistencia } from "@/lib/inasistencias";
import { validarArchivos } from "@/lib/inasistencias/archivos";
import {
  ERROR_DATOS_INASISTENCIA,
  agregarCertificadoComun,
  avisarPushInasistencia,
  esIdInasistencia,
  refrescarInasistencias,
  traducirErrorInasistencia,
  type ResultadoInasistencia,
} from "@/lib/inasistencias/servidor";
import { ERRORES_INASISTENCIAS } from "@/lib/inasistencias/textos";
import { validarAviso } from "@/lib/inasistencias/validar";
import { hoyEnZona } from "@/lib/presencia/fechas";

// Acciones del empleado sobre SUS avisos. Los archivos ya los subió el
// navegador al bucket con su sesión: acá llegan [{ruta, nombre, mime}], se
// valida la forma y la base vuelve a controlar dueño, tamaño y uso.

export async function avisarInasistencia(datos: {
  desde: string;
  hasta: string;
  motivo: string;
  comentario?: string;
  archivos?: unknown;
}): Promise<ResultadoInasistencia> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_INASISTENCIAS.no_autorizado };
  if (typeof datos !== "object" || datos === null) return ERROR_DATOS_INASISTENCIA;

  const aviso = validarAviso(datos, hoyEnZona(new Date()));
  if (!aviso.ok) return { error: aviso.error };
  const archivos = validarArchivos(datos.archivos ?? [], usuario.id);
  if (!archivos.ok) return { error: archivos.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("avisar_inasistencia", {
    p_perfil: null,
    p_desde: aviso.datos.desde,
    p_hasta: aviso.datos.hasta,
    p_motivo: aviso.datos.motivo,
    p_comentario: aviso.datos.comentario,
    p_archivos: archivos.archivos,
  });
  if (error) return { error: traducirErrorInasistencia("avisar_inasistencia", error) };

  const id = Number(data);
  if (!esIdInasistencia(id)) return { ok: true };
  avisarPushInasistencia(id, true);
  refrescarInasistencias(id);
  return { ok: true, id };
}

export async function agregarCertificado(id: number, archivos: unknown): Promise<ResultadoInasistencia> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_INASISTENCIAS.no_autorizado };
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;

  // Solo el dueño usa esta acción: se comprueba con su propia sesión.
  if (!(await getInasistencia(id, { soloDe: usuario.id }))) return { error: ERRORES_INASISTENCIAS.inasistencia_no_encontrada };

  const r = await agregarCertificadoComun(id, archivos, usuario.id);
  if (!r.ok) return r;

  // El dueño avisa siempre a los admins (puede ser el certificado que se le pidió).
  avisarPushInasistencia(id, true);
  refrescarInasistencias(id);
  return { ok: true, id };
}

export async function cancelarMiInasistencia(id: number): Promise<ResultadoInasistencia> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES_INASISTENCIAS.no_autorizado };
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_inasistencia", { p_id: id, p_motivo: null });
  if (error) return { error: traducirErrorInasistencia("cancelar_inasistencia", error) };

  refrescarInasistencias(id);
  return { ok: true, id };
}
