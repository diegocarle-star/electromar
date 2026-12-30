import "server-only";
import { cache } from "react";
import { getUsuarioActual } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { avisosPropios, limiteResolucion, type AvisoInasistencia, type AvisoPropio, type AvisosInasistencias } from "@/lib/inasistencias/avisos";
import { ordenarParaAdmin, rangoDelMes } from "@/lib/inasistencias/dias";
import {
  ESTADOS_INASISTENCIA,
  type ArchivoInasistencia,
  type AvisoDias,
  type EstadoInasistencia,
  type EventoInasistencia,
  type FiltrosInasistencias,
  type Inasistencia,
  type Motivo,
  type TipoEventoInasistencia,
} from "@/lib/inasistencias/tipos";
import type { MimeAdjunto } from "@/lib/chat/adjuntos";
import { leerTodasLasFilas } from "@/lib/presencia/paginar";

// Lecturas de Inasistencias (server-only, siempre con la sesión de quien mira:
// RLS deja al dueño activo y a los admins). Son datos de salud: ni motivos,
// ni comentarios, ni nombres de archivos ni de personas van a los logs; solo códigos.

const COLUMNAS =
  "id, perfil_id, desde, hasta, motivo, comentario, estado, cargada_por, cargada_por_nombre, certificado_pedido_en, resuelta_por, resuelta_por_nombre, resuelta_en, motivo_resolucion, creado_en, actualizado_en";
const LIMITE = 1000;
// Ids por consulta de archivos: la lista va en la URL, así que se parte en lotes.
const IDS_POR_LOTE = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Fila = {
  id: number | string;
  perfil_id: string;
  desde: string;
  hasta: string;
  motivo: string;
  comentario: string | null;
  estado: string;
  cargada_por: string;
  cargada_por_nombre: string;
  certificado_pedido_en: string | null;
  resuelta_por: string | null;
  resuelta_por_nombre: string | null;
  resuelta_en: string | null;
  motivo_resolucion: string | null;
  creado_en: string;
  actualizado_en: string;
};

type FilaArchivo = { id: string; inasistencia_id: number | string; nombre: string; mime: string; bytes: number; subido_por: string; creado_en: string };
type FilaEvento = {
  id: number | string;
  inasistencia_id: number | string;
  tipo: string;
  motivo: string | null;
  autor_id: string | null;
  autor_nombre: string | null;
  creado_en: string;
};

const aArchivo = (f: FilaArchivo): ArchivoInasistencia => ({
  id: f.id,
  nombre: f.nombre,
  mime: f.mime as MimeAdjunto,
  bytes: Number(f.bytes),
  subidoPor: f.subido_por,
  creadoEn: f.creado_en,
});

const aEvento = (f: FilaEvento): EventoInasistencia => ({
  id: Number(f.id),
  tipo: f.tipo as TipoEventoInasistencia,
  motivo: f.motivo,
  autorId: f.autor_id,
  autorNombre: f.autor_nombre,
  creadoEn: f.creado_en,
});

const aInasistencia = (
  f: Fila,
  nombres: ReadonlyMap<string, string>,
  archivos: readonly FilaArchivo[],
  eventos: readonly FilaEvento[],
): Inasistencia => ({
  id: Number(f.id),
  perfilId: f.perfil_id,
  perfilNombre: nombres.get(f.perfil_id) ?? null,
  desde: String(f.desde).slice(0, 10),
  hasta: String(f.hasta).slice(0, 10),
  motivo: f.motivo as Motivo,
  comentario: f.comentario,
  estado: f.estado as EstadoInasistencia,
  cargadaPor: f.cargada_por,
  cargadaPorNombre: f.cargada_por_nombre,
  certificadoPedidoEn: f.certificado_pedido_en,
  resueltaPor: f.resuelta_por,
  resueltaPorNombre: f.resuelta_por_nombre,
  resueltaEn: f.resuelta_en,
  motivoResolucion: f.motivo_resolucion,
  creadoEn: f.creado_en,
  actualizadoEn: f.actualizado_en,
  archivos: archivos.filter((a) => Number(a.inasistencia_id) === Number(f.id)).map(aArchivo),
  eventos: eventos.filter((e) => Number(e.inasistencia_id) === Number(f.id)).map(aEvento),
});

async function nombresDePerfiles(ids: readonly string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("id, nombre").in("id", unicos);
  if (error) {
    console.error("inasistencias: perfiles falló:", error.code ?? "sin código");
    return new Map();
  }
  return new Map((data ?? []).map((p: { id: string; nombre: string }) => [p.id, p.nombre]));
}

// Archivos de los avisos dados, por lotes de ids y paginados (PostgREST corta
// cada respuesta en 1000 filas). Si una lectura falla, sigue sin esos archivos.
async function archivosDe(ids: readonly number[], estricto = false): Promise<FilaArchivo[]> {
  const supabase = await createClient();
  const salida: FilaArchivo[] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_LOTE) {
    const lote = ids.slice(i, i + IDS_POR_LOTE);
    try {
      salida.push(
        ...(await leerTodasLasFilas<FilaArchivo>(
          (primera, ultima) =>
            supabase
              .from("inasistencia_archivos")
              .select("id, inasistencia_id, nombre, mime, bytes, subido_por, creado_en")
              .in("inasistencia_id", lote)
              .order("creado_en")
              .order("id")
              .range(primera, ultima),
          "inasistencia_archivos_error",
        )),
      );
    } catch (error) {
      if (estricto) throw error;
      console.error("inasistencias: archivos falló:", codigoDe(error));
    }
  }
  return salida;
}

function codigoDe(error: unknown): string {
  const codigo = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : null;
  return typeof codigo === "string" && codigo ? codigo : "sin código";
}

// Las filas con sus archivos y eventos, en pocas consultas más (no una por fila).
async function completar(filas: readonly Fila[], conEventos: boolean): Promise<Inasistencia[]> {
  if (filas.length === 0) return [];
  const supabase = await createClient();
  const ids = filas.map((f) => Number(f.id));
  const [nombres, archivos, eventos] = await Promise.all([
    nombresDePerfiles(filas.map((f) => f.perfil_id)),
    archivosDe(ids),
    conEventos
      ? supabase
          .from("inasistencia_eventos")
          .select("id, inasistencia_id, tipo, motivo, autor_id, autor_nombre, creado_en")
          .in("inasistencia_id", ids)
          .order("creado_en")
          .order("id")
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (eventos.error) console.error("inasistencias: eventos falló:", eventos.error.code ?? "sin código");
  return filas.map((f) => aInasistencia(f, nombres, archivos, (eventos.data ?? []) as FilaEvento[]));
}

// Si la lectura falla LANZA: la pantalla muestra el error y nunca un "no hay avisos" falso.
export async function getMisInasistencias(perfilId: string): Promise<Inasistencia[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inasistencias")
    .select(COLUMNAS)
    .eq("perfil_id", perfilId)
    .order("desde", { ascending: false })
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) {
    console.error("getMisInasistencias:", error.code ?? "sin código");
    throw new Error("inasistencias_lectura");
  }
  return completar((data ?? []) as Fila[], false);
}

// Con `soloDe`, solo si es de esa persona (la pantalla del empleado). RLS ya
// limita lo demás: un empleado no ve avisos ajenos aunque lo pida.
export async function getInasistencia(id: number, opciones: { soloDe?: string } = {}): Promise<Inasistencia | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  let consulta = supabase.from("inasistencias").select(COLUMNAS).eq("id", id);
  if (opciones.soloDe) consulta = consulta.eq("perfil_id", opciones.soloDe);
  const { data, error } = await consulta.maybeSingle();
  if (error) {
    console.error("getInasistencia:", error.code ?? "sin código");
    return null;
  }
  if (!data) return null;
  const [completa] = await completar([data as Fila], true);
  return completa ?? null;
}

export async function getInasistenciasAdmin(filtros: FiltrosInasistencias = {}): Promise<Inasistencia[]> {
  const supabase = await createClient();
  let consulta = supabase.from("inasistencias").select(COLUMNAS);
  if (filtros.persona && UUID.test(filtros.persona)) consulta = consulta.eq("perfil_id", filtros.persona);
  if (filtros.estado && (ESTADOS_INASISTENCIA as readonly string[]).includes(filtros.estado)) {
    consulta = consulta.eq("estado", filtros.estado);
  }
  // El mes incluye los avisos que lo tocan aunque empiecen antes o terminen después.
  const mes = rangoDelMes(filtros.mes);
  if (mes) consulta = consulta.lte("desde", mes.hasta).gte("hasta", mes.desde);
  // Por estado ascendente primero ("avisada" es la primera en orden alfabético):
  // si hay más de LIMITE avisos, el corte nunca deja afuera a una pendiente.
  const { data, error } = await consulta
    .order("estado", { ascending: true })
    .order("desde", { ascending: false })
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) {
    console.error("getInasistenciasAdmin:", error.code ?? "sin código");
    throw new Error("inasistencias_lectura");
  }
  return ordenarParaAdmin(await completar((data ?? []) as Fila[], false));
}

// Para Presencia: solo persona, fechas y estado. Paginado (PostgREST corta en
// 1000 filas). Si falla, [] (Presencia no se cae y todo se ve como antes).
export async function getDiasInasistencia(desde: string, hasta: string): Promise<AvisoDias[]> {
  try {
    const supabase = await createClient();
    const filas = await leerTodasLasFilas<AvisoDias>(
      (primera, ultima) =>
        supabase
          .rpc("inasistencias_dias", { p_desde: desde, p_hasta: hasta })
          .order("desde")
          .order("perfil_id")
          .order("hasta")
          .order("estado")
          .range(primera, ultima),
      "inasistencias_dias_error",
    );
    return filas.map((a) => ({
      perfil_id: a.perfil_id,
      desde: String(a.desde).slice(0, 10),
      hasta: String(a.hasta).slice(0, 10),
      estado: a.estado,
    }));
  } catch (error) {
    console.error("getDiasInasistencia:", codigoDe(error));
    return [];
  }
}

// Avisadas de otros (la propia la resuelve otro administrador). 0 si falla.
export const contarInasistenciasPendientes = cache(async (): Promise<number> => {
  const usuario = await getUsuarioActual();
  if (!usuario.esAdmin) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("inasistencias")
    .select("id", { count: "exact", head: true })
    .eq("estado", "avisada")
    .neq("perfil_id", usuario.id);
  if (error) {
    console.error("contarInasistenciasPendientes:", error.code ?? "sin código");
    return 0;
  }
  return count ?? 0;
});

// "Notificaciones del día": a un administrador, cuántos avisos de otros hay por
// resolver; a quien avisó, sus resoluciones de los últimos 7 días y los
// certificados que le pidieron sin atender. Solo ids, estados y fechas: nada de
// motivos. Si una lectura falla, lanza un error con el código (quien llama decide).
export async function avisosDeInasistencias(usuarioId: string, esAdmin: boolean, ahora: Date): Promise<AvisosInasistencias> {
  // Cada lectura por su lado: si falla la propia, el admin conserva su fila de
  // pendientes (y al revés: contarInasistenciasPendientes ya devuelve 0 si falla).
  const [pendientesAdmin, propios] = await Promise.all([
    esAdmin ? contarInasistenciasPendientes() : 0,
    leerAvisosPropios(usuarioId, ahora).catch((error: unknown): AvisoInasistencia[] => {
      console.error("avisosDeInasistencias:", codigoDe(error));
      return [];
    }),
  ]);
  return { pendientesAdmin, propios };
}

type FilaPropia = { id: number | string; estado: string; desde: string; hasta: string; resuelta_en: string | null; certificado_pedido_en: string | null };

async function leerAvisosPropios(usuarioId: string, ahora: Date): Promise<AvisoInasistencia[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inasistencias")
    .select("id, estado, desde, hasta, resuelta_en, certificado_pedido_en")
    .eq("perfil_id", usuarioId)
    .neq("estado", "cancelada")
    .or(`resuelta_en.gte.${limiteResolucion(ahora)},certificado_pedido_en.not.is.null`)
    .order("id", { ascending: false })
    .limit(LIMITE);
  if (error) throw new Error(`inasistencias: ${error.code ?? "sin código"}`);
  const filas = (data ?? []) as FilaPropia[];

  // Un certificado pedido se atiende con un archivo posterior: se mira el último de cada aviso.
  const conPedido = filas.filter((f) => f.certificado_pedido_en).map((f) => Number(f.id));
  const ultimoArchivo = new Map<number, string>();
  // Si no se pueden leer los archivos no se sabe si el pedido ya se atendió: no se avisa de pedidos.
  let archivosLeidos = true;
  const archivos = await archivosDe(conPedido, true).catch((error: unknown): FilaArchivo[] => {
    console.error("avisosDeInasistencias: archivos falló:", codigoDe(error));
    archivosLeidos = false;
    return [];
  });
  for (const a of archivos) {
    const id = Number(a.inasistencia_id);
    const previo = ultimoArchivo.get(id);
    if (!previo || Date.parse(a.creado_en) > Date.parse(previo)) ultimoArchivo.set(id, a.creado_en);
  }
  const avisos: AvisoPropio[] = filas.map((f) => ({
    id: Number(f.id),
    estado: f.estado as EstadoInasistencia,
    desde: String(f.desde).slice(0, 10),
    hasta: String(f.hasta).slice(0, 10),
    resueltaEn: f.resuelta_en,
    certificadoPedidoEn: archivosLeidos ? f.certificado_pedido_en : null,
    ultimoArchivoEn: ultimoArchivo.get(Number(f.id)) ?? null,
  }));
  return avisosPropios(avisos, ahora);
}

// Personas a las que un administrador puede cargarles un aviso: internas y activas,
// sin él mismo (para lo propio está Mi jornada).
export async function getPersonasParaCargar(excluirId: string): Promise<{ id: string; nombre: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("perfiles")
    .select("id, usuario, nombre")
    .eq("activo", true)
    .eq("tipo", "interno")
    .neq("id", excluirId)
    .order("nombre");
  if (error) {
    console.error("getPersonasParaCargar:", error.code ?? "sin código");
    return [];
  }
  return (data ?? []).map((p: { id: string; usuario: string; nombre: string | null }) => ({ id: p.id, nombre: p.nombre || p.usuario }));
}

// Todas las personas (también inactivas) para el filtro por persona de la lista.
export async function getPersonasParaFiltro(): Promise<{ id: string; nombre: string; activo: boolean }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("id, usuario, nombre, activo, tipo").eq("tipo", "interno").order("nombre");
  if (error) {
    console.error("getPersonasParaFiltro:", error.code ?? "sin código");
    return [];
  }
  return (data ?? []).map((p: { id: string; usuario: string; nombre: string | null; activo: boolean }) => ({
    id: p.id,
    nombre: p.nombre || p.usuario,
    activo: Boolean(p.activo),
  }));
}
