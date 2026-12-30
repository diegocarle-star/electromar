import "server-only";
import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { validarArchivos } from "@/lib/inasistencias/archivos";
import { esIdInasistencia } from "@/lib/inasistencias/servidor";
import { ERRORES_INASISTENCIAS } from "@/lib/inasistencias/textos";
import type { ArchivoRpc } from "@/lib/inasistencias/tipos";
import { mapaHorarioEfectivo } from "@/lib/presencia";
import { hoyEnZona } from "@/lib/presencia/fechas";
import { enviarPushPermiso } from "@/lib/push/enviar";
import { createClient } from "@/lib/supabase/server";
import { ERROR_GENERICO_PERMISOS, ERRORES_PERMISOS, esErrorConocidoPermiso, textoDeErrorPermiso } from "./textos";
import { validarPermiso } from "./validar";

// Piezas compartidas por las Server Actions del empleado y del administrador.
// Nada de lo que pasa acá loguea motivos, comentarios, horarios ni nombres.

export type ResultadoPermiso = { ok?: boolean; error?: string; id?: number };
export type DatosPedidoPermiso = {
  fecha: string;
  desde: string;
  hasta: string;
  motivo: string;
  comentario?: string;
  archivos?: unknown;
};

// Los ids de permisos son bigint positivos, como los de los avisos.
export const esIdPermiso = esIdInasistencia;

export const ERROR_DATOS_PERMISO: ResultadoPermiso = { error: ERROR_GENERICO_PERMISOS };

export function traducirErrorPermiso(funcion: string, error: { message: string; code?: string }): string {
  if (!esErrorConocidoPermiso(error.message)) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return textoDeErrorPermiso(error.message);
}

// El push sale después de responder y nunca frena la acción.
export function avisarPushPermiso(id: number, paraAdmin: boolean): void {
  after(async () => {
    try {
      await enviarPushPermiso(await createClient(), id, paraAdmin);
    } catch {
      console.error("push: fallo inesperado al avisar un permiso");
    }
  });
}

export function refrescarPermisos(id?: number): void {
  revalidatePath("/mi-jornada/inasistencias");
  revalidatePath("/admin/inasistencias");
  revalidatePath("/presencia");
  if (id !== undefined) {
    revalidatePath(`/mi-jornada/inasistencias/permiso/${id}`);
    revalidatePath(`/admin/inasistencias/permiso/${id}`);
  }
  refresh();
}

// Dueño del permiso (RLS: un admin lo ve), para decidir a quién avisa el push.
export async function perfilDePermiso(id: number): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("permisos_horas").select("perfil_id").eq("id", id).maybeSingle();
  return typeof data?.perfil_id === "string" ? data.perfil_id : null;
}

// La validación de archivos es la de inasistencias; el tope habla de "permiso".
function validarComprobantes(entrada: unknown, quienSubeId: string): { ok: true; archivos: ArchivoRpc[] } | { ok: false; error: string } {
  const validos = validarArchivos(entrada, quienSubeId);
  if (validos.ok || validos.error !== ERRORES_INASISTENCIAS.demasiados_archivos) return validos;
  return { ok: false, error: ERRORES_PERMISOS.demasiados_archivos };
}

// "Dentro de la jornada" lo controla la aplicación: si no se puede leer el
// horario no se envía el pedido (la base no lo vuelve a mirar).
async function validarContraHorario(datos: DatosPedidoPermiso, perfilId: string, paraOtro: boolean) {
  const hoy = hoyEnZona(new Date());
  const forma = validarPermiso(datos, hoy);
  if (!forma.ok) return forma;
  try {
    const horarios = await mapaHorarioEfectivo([perfilId], [forma.datos.fecha]);
    return validarPermiso(datos, hoy, horarios[`${perfilId}|${forma.datos.fecha}`], paraOtro);
  } catch {
    console.error("permisos: no se pudo leer el horario del día");
    return { ok: false as const, error: ERROR_GENERICO_PERMISOS };
  }
}

// Pedir o cargar un permiso. `perfilId` null = el propio.
export async function crearPermiso(
  datos: DatosPedidoPermiso,
  perfilId: string | null,
  quienCargaId: string,
): Promise<ResultadoPermiso> {
  const duenoId = perfilId ?? quienCargaId;
  const permiso = await validarContraHorario(datos, duenoId, duenoId !== quienCargaId);
  if (!permiso.ok) return { error: permiso.error };
  const archivos = validarComprobantes(datos.archivos ?? [], quienCargaId);
  if (!archivos.ok) return { error: archivos.error };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pedir_permiso_horas", {
    p_perfil: perfilId,
    p_fecha: permiso.datos.fecha,
    p_desde: permiso.datos.desde,
    p_hasta: permiso.datos.hasta,
    p_motivo: permiso.datos.motivo,
    p_comentario: permiso.datos.comentario,
    p_archivos: archivos.archivos,
  });
  if (error) return { error: traducirErrorPermiso("pedir_permiso_horas", error) };

  const id = Number(data);
  if (!esIdPermiso(id)) return { ok: true };
  // Cargado para otra persona se le avisa a ella; para uno mismo, a los admins.
  avisarPushPermiso(id, duenoId === quienCargaId);
  refrescarPermisos(id);
  return { ok: true, id };
}

// Agregar comprobante, igual para el dueño y para un admin (la base controla
// quién puede). Sin push ni refresco: lo hace cada acción.
export async function agregarComprobanteComun(id: number, archivos: unknown, quienSubeId: string): Promise<ResultadoPermiso> {
  if (!esIdPermiso(id)) return ERROR_DATOS_PERMISO;
  const validos = validarComprobantes(archivos, quienSubeId);
  if (!validos.ok) return { error: validos.error };
  if (validos.archivos.length === 0) return { error: ERRORES_PERMISOS.archivos_invalidos };
  const supabase = await createClient();
  const { error } = await supabase.rpc("agregar_comprobante_permiso", { p_id: id, p_archivos: validos.archivos });
  if (error) return { error: traducirErrorPermiso("agregar_comprobante_permiso", error) };
  return { ok: true, id };
}
