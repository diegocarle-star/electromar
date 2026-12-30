import "server-only";
import { cache } from "react";
import { getUsuarioActual } from "@/lib/auth";
import type { MimeAdjunto } from "@/lib/chat/adjuntos";
import { limiteResolucion } from "@/lib/inasistencias/avisos";
import { rangoDelMes } from "@/lib/inasistencias/dias";
import type { ArchivoInasistencia, Motivo } from "@/lib/inasistencias/tipos";
import { avisosPropiosPermisos, type AvisoPermiso, type AvisosPermisos, type PermisoPropio } from "@/lib/permisos-horas/avisos";
import type { ContextoPermisos } from "@/lib/permisos-horas/presencia";
import {
  ESTADOS_PERMISO,
  type EstadoPermiso,
  type EventoPermiso,
  type FiltrosPermisos,
  type PermisoDia,
  type PermisoHoras,
  type TipoEventoPermiso,
} from "@/lib/permisos-horas/tipos";
import { normalizarHora } from "@/lib/permisos-horas/validar";
import { mapaHorarioEfectivo } from "@/lib/presencia";
import { leerTodasLasFilas } from "@/lib/presencia/paginar";
import { createClient } from "@/lib/supabase/server";

// Lecturas de Permisos por horas (server-only, con la sesión de quien mira: RLS
// deja al dueño activo y a los admins). Son datos de salud: a los logs van solo códigos.

const COLUMNAS =
  "id, perfil_id, fecha, hora_desde, hora_hasta, motivo, comentario, estado, cargado_por, cargado_por_nombre, comprobante_pedido_en, resuelto_por, resuelto_por_nombre, resuelto_en, motivo_resolucion, creado_en, actualizado_en";
const LIMITE = 1000;
// La lista de ids va en la URL: se parte en lotes.
const IDS_POR_LOTE = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Fila = {
  id: number | string;
  perfil_id: string;
  fecha: string;
  hora_desde: string;
  hora_hasta: string;
  motivo: string;
  comentario: string | null;
  estado: string;
  cargado_por: string;
  cargado_por_nombre: string;
  comprobante_pedido_en: string | null;
  resuelto_por: string | null;
  resuelto_por_nombre: string | null;
  resuelto_en: string | null;
  motivo_resolucion: string | null;
  creado_en: string;
  actualizado_en: string;
};

type FilaArchivo = { id: string; permiso_id: number | string; nombre: string; mime: string; bytes: number; subido_por: string; creado_en: string };
type FilaEvento = {
  id: number | string;
  permiso_id: number | string;
  tipo: string;
  motivo: string | null;
  autor_id: string | null;
  autor_nombre: string | null;
  creado_en: string;
};

// La base devuelve "10:00:00".
const hora = (valor: string) => normalizarHora(valor) ?? String(valor).slice(0, 5);

const aArchivo = (f: FilaArchivo): ArchivoInasistencia => ({
  id: f.id,
  nombre: f.nombre,
  mime: f.mime as MimeAdjunto,
  bytes: Number(f.bytes),
  subidoPor: f.subido_por,
  creadoEn: f.creado_en,
});

const aEvento = (f: FilaEvento): EventoPermiso => ({
  id: Number(f.id),
  tipo: f.tipo as TipoEventoPermiso,
  motivo: f.motivo,
  autorId: f.autor_id,
  autorNombre: f.autor_nombre,
  creadoEn: f.creado_en,
});

const aPermiso = (
  f: Fila,
  nombres: ReadonlyMap<string, string>,
  archivos: readonly FilaArchivo[],
  eventos: readonly FilaEvento[],
): PermisoHoras => ({
  id: Number(f.id),
  perfilId: f.perfil_id,
  perfilNombre: nombres.get(f.perfil_id) ?? null,
  fecha: String(f.fecha).slice(0, 10),
  desde: hora(f.hora_desde),
  hasta: hora(f.hora_hasta),
  motivo: f.motivo as Motivo,
  comentario: f.comentario,
  estado: f.estado as EstadoPermiso,
  cargadoPor: f.cargado_por,
  cargadoPorNombre: f.cargado_por_nombre,
  comprobantePedidoEn: f.comprobante_pedido_en,
  resueltoPor: f.resuelto_por,
  resueltoPorNombre: f.resuelto_por_nombre,
  resueltoEn: f.resuelto_en,
  motivoResolucion: f.motivo_resolucion,
  creadoEn: f.creado_en,
  actualizadoEn: f.actualizado_en,
  archivos: archivos.filter((a) => Number(a.permiso_id) === Number(f.id)).map(aArchivo),
  eventos: eventos.filter((e) => Number(e.permiso_id) === Number(f.id)).map(aEvento),
});

function codigoDe(error: unknown): string {
  const codigo = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : null;
  return typeof codigo === "string" && codigo ? codigo : "sin código";
}

async function nombresDePerfiles(ids: readonly string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("id, nombre").in("id", unicos);
  if (error) {
    console.error("permisos: perfiles falló:", error.code ?? "sin código");
    return new Map();
  }
  return new Map((data ?? []).map((p: { id: string; nombre: string }) => [p.id, p.nombre]));
}

// Si una lectura falla, sigue sin esos archivos.
async function archivosDe(ids: readonly number[]): Promise<FilaArchivo[]> {
  const supabase = await createClient();
  const salida: FilaArchivo[] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_LOTE) {
    const lote = ids.slice(i, i + IDS_POR_LOTE);
    try {
      salida.push(
        ...(await leerTodasLasFilas<FilaArchivo>(
          (primera, ultima) =>
            supabase
              .from("permiso_horas_archivos")
              .select("id, permiso_id, nombre, mime, bytes, subido_por, creado_en")
              .in("permiso_id", lote)
              .order("creado_en")
              .order("id")
              .range(primera, ultima),
          "permiso_horas_archivos_error",
        )),
      );
    } catch (error) {
      console.error("permisos: archivos falló:", codigoDe(error));
    }
  }
  return salida;
}

async function completar(filas: readonly Fila[], conEventos: boolean): Promise<PermisoHoras[]> {
  if (filas.length === 0) return [];
  const supabase = await createClient();
  const ids = filas.map((f) => Number(f.id));
  const [nombres, archivos, eventos] = await Promise.all([
    nombresDePerfiles(filas.map((f) => f.perfil_id)),
    archivosDe(ids),
    conEventos
      ? supabase
          .from("permiso_horas_eventos")
          .select("id, permiso_id, tipo, motivo, autor_id, autor_nombre, creado_en")
          .in("permiso_id", ids)
          .order("creado_en")
          .order("id")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (eventos.error) console.error("permisos: eventos falló:", eventos.error.code ?? "sin código");
  return filas.map((f) => aPermiso(f, nombres, archivos, (eventos.data ?? []) as FilaEvento[]));
}

// Si la lectura falla LANZA: la pantalla muestra el error y nunca un "no hay" falso.
export async function getMisPermisos(perfilId: string): Promise<PermisoHoras[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("permisos_horas")
    .select(COLUMNAS)
    .eq("perfil_id", perfilId)
    .order("fecha", { ascending: false })
    .order("hora_desde", { ascending: false })
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) {
    console.error("getMisPermisos:", error.code ?? "sin código");
    throw new Error("permisos_lectura");
  }
  return completar((data ?? []) as Fila[], false);
}

export async function getPermiso(id: number, opciones: { soloDe?: string } = {}): Promise<PermisoHoras | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  let consulta = supabase.from("permisos_horas").select(COLUMNAS).eq("id", id);
  if (opciones.soloDe) consulta = consulta.eq("perfil_id", opciones.soloDe);
  const { data, error } = await consulta.maybeSingle();
  if (error) {
    console.error("getPermiso:", error.code ?? "sin código");
    return null;
  }
  if (!data) return null;
  const [completo] = await completar([data as Fila], true);
  return completo ?? null;
}

async function leerFilasAdmin(filtros: FiltrosPermisos, pendientes: boolean): Promise<Fila[]> {
  const supabase = await createClient();
  let consulta = supabase.from("permisos_horas").select(COLUMNAS);
  consulta = pendientes ? consulta.eq("estado", "pendiente") : consulta.neq("estado", "pendiente");
  if (filtros.persona && UUID.test(filtros.persona)) consulta = consulta.eq("perfil_id", filtros.persona);
  if (filtros.estado && (ESTADOS_PERMISO as readonly string[]).includes(filtros.estado)) {
    consulta = consulta.eq("estado", filtros.estado);
  }
  const mes = rangoDelMes(filtros.mes);
  if (mes) consulta = consulta.gte("fecha", mes.desde).lte("fecha", mes.hasta);
  const { data, error } = await consulta
    .order("fecha", { ascending: false })
    .order("hora_desde", { ascending: false })
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) {
    console.error("getPermisosAdmin:", error.code ?? "sin código");
    throw new Error("permisos_lectura");
  }
  return (data ?? []) as Fila[];
}

// Pendientes primero. Se leen aparte para que el corte de filas nunca los deje afuera.
export async function getPermisosAdmin(filtros: FiltrosPermisos = {}): Promise<PermisoHoras[]> {
  const [pendientes, resto] = await Promise.all([leerFilasAdmin(filtros, true), leerFilasAdmin(filtros, false)]);
  return completar([...pendientes, ...resto], false);
}

// Pendientes de otros (el propio lo resuelve otro administrador). 0 si falla.
export const contarPermisosPendientes = cache(async (): Promise<number> => {
  const usuario = await getUsuarioActual();
  if (!usuario.esAdmin) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("permisos_horas")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente")
    .neq("perfil_id", usuario.id);
  if (error) {
    console.error("contarPermisosPendientes:", error.code ?? "sin código");
    return 0;
  }
  return count ?? 0;
});

// Permisos aprobados del rango (con `perfilId`, solo los de esa persona). Si la
// lectura falla devuelve [] y Presencia se ve como sin permisos.
export async function leerPermisosAprobados(desde: string, hasta: string, perfilId?: string): Promise<PermisoDia[]> {
  try {
    const supabase = await createClient();
    const filas = await leerTodasLasFilas<{ perfil_id: string; fecha: string; hora_desde: string; hora_hasta: string }>(
      (primera, ultima) => {
        const consulta = supabase.rpc("permisos_horas_dias", { p_desde: desde, p_hasta: hasta });
        return (perfilId ? consulta.eq("perfil_id", perfilId) : consulta)
          .order("fecha")
          .order("perfil_id")
          .order("hora_desde")
          .range(primera, ultima);
      },
      "permisos_horas_dias_error",
    );
    return filas.map((f) => ({
      perfil_id: f.perfil_id,
      fecha: String(f.fecha).slice(0, 10),
      desde: hora(f.hora_desde),
      hasta: hora(f.hora_hasta),
    }));
  } catch (error) {
    console.error("leerPermisosAprobados:", codigoDe(error));
    return [];
  }
}

// Lo mismo más el horario de esos días, para ajustar filas. Ante una falla, vacío.
export async function cargarContextoPermisos(desde: string, hasta: string, perfilId?: string): Promise<ContextoPermisos> {
  try {
    const permisos = await leerPermisosAprobados(desde, hasta, perfilId);
    const horarios = await mapaHorarioEfectivo(
      permisos.map((p) => p.perfil_id),
      permisos.map((p) => p.fecha),
    );
    return { permisos, horarios };
  } catch (error) {
    console.error("cargarContextoPermisos:", codigoDe(error));
    return { permisos: [], horarios: {} };
  }
}

async function leerAvisosPropios(usuarioId: string, ahora: Date): Promise<AvisoPermiso[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("permisos_horas")
    .select("id, estado, fecha, resuelto_en, comprobante_pedido_en")
    .eq("perfil_id", usuarioId)
    .neq("estado", "cancelado")
    .or(`resuelto_en.gte.${limiteResolucion(ahora)},comprobante_pedido_en.not.is.null`)
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) throw error;
  const filas: PermisoPropio[] = (data ?? []).map(
    (f: { id: number | string; estado: string; fecha: string; resuelto_en: string | null; comprobante_pedido_en: string | null }) => ({
      id: Number(f.id),
      estado: f.estado as EstadoPermiso,
      fecha: String(f.fecha).slice(0, 10),
      resueltoEn: f.resuelto_en,
      comprobantePedidoEn: f.comprobante_pedido_en,
    }),
  );
  return avisosPropiosPermisos(filas, ahora);
}

// Si falla la lectura propia, el admin conserva su fila de pendientes (y al revés).
export async function avisosDePermisos(usuarioId: string, esAdmin: boolean, ahora: Date): Promise<AvisosPermisos> {
  const [pendientesAdmin, propios] = await Promise.all([
    esAdmin ? contarPermisosPendientes() : 0,
    leerAvisosPropios(usuarioId, ahora).catch((error: unknown): AvisoPermiso[] => {
      console.error("avisosDePermisos:", codigoDe(error));
      return [];
    }),
  ]);
  return { pendientesAdmin, propios };
}
