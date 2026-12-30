import "server-only";
import { after } from "next/server";
import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { enviarPushInasistencia } from "@/lib/push/enviar";
import { validarArchivos } from "./archivos";
import { ERROR_GENERICO_INASISTENCIAS, ERRORES_INASISTENCIAS, esErrorConocidoInasistencia, textoDeErrorInasistencia } from "./textos";

// Piezas compartidas por las Server Actions del empleado y del administrador.
// Nada de lo que pasa acá loguea motivos, comentarios ni nombres: solo códigos.

export type ResultadoInasistencia = { ok?: boolean; error?: string; id?: number };

export const esIdInasistencia = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
export const esUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);

export function traducirErrorInasistencia(funcion: string, error: { message: string; code?: string }): string {
  if (!esErrorConocidoInasistencia(error.message)) console.error(`${funcion} falló:`, error.code ?? "sin código");
  return textoDeErrorInasistencia(error.message);
}

// El push sale después de responder y nunca frena la acción.
export function avisarPushInasistencia(id: number, paraAdmin: boolean): void {
  after(async () => {
    try {
      await enviarPushInasistencia(await createClient(), id, paraAdmin);
    } catch {
      console.error("push: fallo inesperado al avisar una inasistencia");
    }
  });
}

export function refrescarInasistencias(id?: number): void {
  revalidatePath("/mi-jornada/inasistencias");
  revalidatePath("/admin/inasistencias");
  revalidatePath("/presencia");
  if (id !== undefined) {
    revalidatePath(`/mi-jornada/inasistencias/${id}`);
    revalidatePath(`/admin/inasistencias/${id}`);
  }
  refresh();
}

export const ERROR_DATOS_INASISTENCIA: ResultadoInasistencia = { error: ERROR_GENERICO_INASISTENCIAS };

// Dueño del aviso (RLS: un admin lo ve), para decidir a quién avisa el push.
export async function perfilDeInasistencia(id: number): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("inasistencias").select("perfil_id").eq("id", id).maybeSingle();
  return typeof data?.perfil_id === "string" ? data.perfil_id : null;
}

// Agregar certificado: la misma validación y la misma RPC para el dueño y para un
// administrador (la base controla quién puede). Sin push ni refresco: lo hace cada acción.
export async function agregarCertificadoComun(id: number, archivos: unknown, quienSubeId: string): Promise<ResultadoInasistencia> {
  if (!esIdInasistencia(id)) return ERROR_DATOS_INASISTENCIA;
  const validos = validarArchivos(archivos, quienSubeId);
  if (!validos.ok) return { error: validos.error };
  if (validos.archivos.length === 0) return { error: ERRORES_INASISTENCIAS.archivos_invalidos };
  const supabase = await createClient();
  const { error } = await supabase.rpc("agregar_certificado_inasistencia", { p_id: id, p_archivos: validos.archivos });
  if (error) return { error: traducirErrorInasistencia("agregar_certificado_inasistencia", error) };
  return { ok: true, id };
}
