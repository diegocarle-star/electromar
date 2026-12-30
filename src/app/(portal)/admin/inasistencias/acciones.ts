"use server";

import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { validarArchivos } from "@/lib/inasistencias/archivos";
import {
  ERROR_DATOS_INASISTENCIA,
  agregarCertificadoComun,
  avisarPushInasistencia,
  esIdInasistencia,
  esUuid,
  perfilDeInasistencia,
  refrescarInasistencias,
  traducirErrorInasistencia,
  type ResultadoInasistencia,
} from "@/lib/inasistencias/servidor";
import { ERRORES_INASISTENCIAS } from "@/lib/inasistencias/textos";
import { validarAviso, validarMotivo, validarResolucion } from "@/lib/inasistencias/validar";
import { hoyEnZona } from "@/lib/presencia/fechas";

// Acciones de los administradores. Cada una arranca con exigirAdmin(); la
// base controla además que sea admin activo y que nadie resuelva lo propio.

// Carga un aviso por otra persona (el que avisa por teléfono). Los archivos los
// sube el propio administrador, a su carpeta.
export async function cargarInasistencia(datos: {
  perfilId: string;
  desde: string;
  hasta: string;
  motivo: string;
  comentario?: string;
  archivos?: unknown;
}): Promise<ResultadoInasistencia> {
  const admin = await exigirAdmin();
  if (typeof datos !== "object" || datos === null || !esUuid(datos.perfilId)) return ERROR_DATOS_INASISTENCIA;

  const aviso = validarAviso(datos, hoyEnZona(new Date()));
  if (!aviso.ok) return { error: aviso.error };
  const archivos = validarArchivos(datos.archivos ?? [], admin.id);
  if (!archivos.ok) return { error: archivos.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("avisar_inasistencia", {
    p_perfil: datos.perfilId,
    p_desde: aviso.datos.desde,
    p_hasta: aviso.datos.hasta,
    p_motivo: aviso.datos.motivo,
    p_comentario: aviso.datos.comentario,
    p_archivos: archivos.archivos,
  });
  if (error) return { error: traducirErrorInasistencia("avisar_inasistencia", error) };

  const id = Number(data);
  if (!esIdInasistencia(id)) return { ok: true };
  // Si se cargó para otra persona se le avisa a ella; si fue para uno mismo, a los demás admins.
  avisarPushInasistencia(id, datos.perfilId === admin.id);
  refrescarInasistencias(id);
  return { ok: true, id };
}

export async function resolverInasistencia(
  id: number,
  estado: "justificada" | "no_justificada",
  motivo: string,
  esCambio = false,
): Promise<ResultadoInasistencia> {
  await exigirAdmin();
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;
  const decision = validarResolucion({ estado, motivo, esCambio });
  if (!decision.ok) return { error: decision.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolver_inasistencia", {
    p_id: id,
    p_estado: decision.datos.estado,
    p_motivo: decision.datos.motivo,
  });
  if (error) return { error: traducirErrorInasistencia("resolver_inasistencia", error) };

  avisarPushInasistencia(id, false);
  refrescarInasistencias(id);
  return { ok: true, id };
}

export async function pedirCertificado(id: number): Promise<ResultadoInasistencia> {
  await exigirAdmin();
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;

  const supabase = await createClient();
  const { error } = await supabase.rpc("pedir_certificado_inasistencia", { p_id: id });
  if (error) return { error: traducirErrorInasistencia("pedir_certificado_inasistencia", error) };

  avisarPushInasistencia(id, false);
  refrescarInasistencias(id);
  return { ok: true, id };
}

// Un admin cancela cualquier aviso, con motivo. Si era el suyo, avisa a los demás admins.
export async function cancelarInasistencia(id: number, motivo: string): Promise<ResultadoInasistencia> {
  const admin = await exigirAdmin();
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;

  const duenoId = await perfilDeInasistencia(id);
  if (!duenoId) return { error: ERRORES_INASISTENCIAS.inasistencia_no_encontrada };
  const propia = duenoId === admin.id;
  const texto = validarMotivo(motivo, !propia);
  if (!texto.ok) return { error: texto.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cancelar_inasistencia", { p_id: id, p_motivo: texto.datos });
  if (error) return { error: traducirErrorInasistencia("cancelar_inasistencia", error) };

  avisarPushInasistencia(id, propia);
  refrescarInasistencias(id);
  return { ok: true, id };
}

// Un administrador agrega un certificado al aviso de otra persona (o al suyo).
// Los archivos los subió él a su carpeta. Sin push: la persona lo ve en su detalle.
export async function agregarCertificadoAdmin(id: number, archivos: unknown): Promise<ResultadoInasistencia> {
  const admin = await exigirAdmin();
  const r = await agregarCertificadoComun(id, archivos, admin.id);
  if (r.ok) refrescarInasistencias(id);
  return r;
}
