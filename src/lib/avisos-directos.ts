import "server-only";
import { cache } from "react";
import { getUsuarioActual, type Usuario } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { leerTodasLasFilas } from "@/lib/presencia/paginar";
import type { MimeAdjunto } from "@/lib/chat/adjuntos";
import {
  TIPOS_AVISO,
  type ArchivoAviso,
  type AvisoDetalle,
  type Destinatario,
  type EstadoAviso,
  type ResumenTipo,
  type TemaAviso,
  type TipoAviso,
  type TipoEventoAviso,
} from "@/lib/avisos-directos/tipos";

// Lecturas de Avisos directos (server-only, siempre con la sesión de quien
// mira: RLS deja solo a las dos partes). Pueden llevar DATOS DE SALUD: a los
// logs van solo el nombre de la función y el código de error.

const COLUMNAS =
  "id, remitente_id, remitente_nombre, destinatario_id, destinatario_nombre, tipo, tema, titulo, detalle, pide_decision, estado, visto_en, decidido_en, motivo, novedad_remitente_en, novedad_destinatario_en, creado_en, actualizado_en";

type Fila = {
  id: number | string;
  remitente_id: string;
  remitente_nombre: string;
  destinatario_id: string;
  destinatario_nombre: string;
  tipo: TipoAviso;
  tema: TemaAviso;
  titulo: string;
  detalle: string;
  pide_decision: boolean;
  estado: EstadoAviso;
  visto_en: string | null;
  decidido_en: string | null;
  motivo: string | null;
  novedad_remitente_en: string | null;
  novedad_destinatario_en: string | null;
  creado_en: string;
  actualizado_en: string;
};

type FilaMensaje = { id: number | string; autor_id: string; autor_nombre: string; texto: string | null; creado_en: string };
type FilaArchivo = {
  id: string;
  mensaje_id: number | string | null;
  nombre: string;
  mime: MimeAdjunto;
  bytes: number;
  subido_por: string;
  creado_en: string;
};
type FilaEvento = { id: number | string; tipo: TipoEventoAviso; autor_nombre: string; creado_en: string };

const codigoDe = (error: unknown): string => {
  const codigo = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : null;
  return typeof codigo === "string" && codigo ? codigo : "sin código";
};

const sinAcceso = (u: Usuario) => !u.activo || u.esExterno || u.debeCambiarClave;

// ¿Se muestra el módulo? Está en algún par o en algún aviso. Si falla, no.
export const tieneAvisosDirectos = cache(async (usuario: Usuario): Promise<boolean> => {
  if (sinAcceso(usuario)) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("avisos_directos_acceso");
  if (error) {
    console.error("tieneAvisosDirectos:", codigoDe(error));
    return false;
  }
  return data === true;
});

// A quiénes les puede mandar quien mira. Vacío: no puede crear avisos.
export async function getDestinatarios(): Promise<Destinatario[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("avisos_directos_destinatarios");
  if (error) {
    console.error("getDestinatarios:", codigoDe(error));
    return [];
  }
  return ((data ?? []) as Destinatario[]).map((d) => ({ id: d.id, nombre: d.nombre }));
}

// Para el menú y la campana. Si falla, 0.
export const contarAvisosDirectos = cache(async (): Promise<number> => {
  if (sinAcceso(await getUsuarioActual())) return 0;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("contar_avisos_directos");
  if (error) {
    console.error("contarAvisosDirectos:", codigoDe(error));
    return 0;
  }
  return Number(data) || 0;
});

type FilaResumenTipo = { tipo: TipoAviso; total: number; por_atender: number; por_decidir: number; en_espera: number };

// Los números de las tarjetas, siempre una por sección. Si falla, en cero.
export async function getResumenAvisos(): Promise<ResumenTipo[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resumen_avisos_directos");
  if (error) console.error("getResumenAvisos:", codigoDe(error));
  const filas = (data ?? []) as FilaResumenTipo[];
  return TIPOS_AVISO.map((tipo) => {
    const f = filas.find((x) => x.tipo === tipo);
    return {
      tipo,
      total: f?.total ?? 0,
      porAtender: f?.por_atender ?? 0,
      porDecidir: f?.por_decidir ?? 0,
      enEspera: f?.en_espera ?? 0,
    };
  });
}

const aArchivo = (f: FilaArchivo): ArchivoAviso => ({
  id: f.id,
  nombre: f.nombre,
  mime: f.mime,
  bytes: Number(f.bytes),
  subidoPor: f.subido_por,
  creadoEn: f.creado_en,
});

async function leerConversacion(id: number) {
  const supabase = await createClient();
  const filasDe = <T>(tabla: string, columnas: string) =>
    leerTodasLasFilas<T>(
      (primera, ultima) =>
        supabase.from(tabla).select(columnas).eq("aviso_id", id).order("creado_en").order("id").range(primera, ultima),
      `${tabla}_error`,
    );
  return Promise.all([
    filasDe<FilaMensaje>("avisos_directos_mensajes", "id, autor_id, autor_nombre, texto, creado_en"),
    filasDe<FilaArchivo>("avisos_directos_archivos", "id, mensaje_id, nombre, mime, bytes, subido_por, creado_en"),
    filasDe<FilaEvento>("avisos_directos_eventos", "id, tipo, autor_nombre, creado_en"),
  ]);
}

// null si no existe o no es de quien mira. Si una lectura falla LANZA: un
// detalle a medias haría dar por leída una respuesta que no se ve.
export async function getAviso(id: number): Promise<AvisoDetalle | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const usuario = await getUsuarioActual();
  const supabase = await createClient();
  // El aviso se lee ANTES que la conversación: así la hora de la novedad nunca
  // es posterior a lo que se muestra.
  const { data, error } = await supabase.from("avisos_directos").select(COLUMNAS).eq("id", id).maybeSingle();
  if (error) {
    console.error("getAviso:", codigoDe(error));
    throw new Error("avisos_directos_lectura");
  }
  const f = data as Fila | null;
  if (!f || (usuario.id !== f.remitente_id && usuario.id !== f.destinatario_id)) return null;

  const [mensajes, archivos, eventos] = await leerConversacion(id).catch((e: unknown) => {
    console.error("getAviso:", codigoDe(e));
    throw new Error("avisos_directos_lectura");
  });
  const archivosDe = (mensaje: number | null) =>
    archivos.filter((a) => (a.mensaje_id === null ? null : Number(a.mensaje_id)) === mensaje).map(aArchivo);
  const miRol = usuario.id === f.remitente_id ? "remitente" : "destinatario";

  return {
    id: Number(f.id),
    miRol,
    remitenteId: f.remitente_id,
    remitenteNombre: f.remitente_nombre,
    destinatarioId: f.destinatario_id,
    destinatarioNombre: f.destinatario_nombre,
    tipo: f.tipo,
    tema: f.tema,
    titulo: f.titulo,
    detalle: f.detalle,
    pideDecision: f.pide_decision,
    estado: f.estado,
    vistoEn: f.visto_en,
    decididoEn: f.decidido_en,
    motivo: f.motivo,
    novedadEn: miRol === "remitente" ? f.novedad_remitente_en : f.novedad_destinatario_en,
    creadoEn: f.creado_en,
    actualizadoEn: f.actualizado_en,
    archivos: archivosDe(null),
    mensajes: mensajes.map((m) => ({
      id: Number(m.id),
      autorId: m.autor_id,
      autorNombre: m.autor_nombre,
      texto: m.texto,
      creadoEn: m.creado_en,
      archivos: archivosDe(Number(m.id)),
    })),
    eventos: eventos.map((e) => ({ id: Number(e.id), tipo: e.tipo, autorNombre: e.autor_nombre, creadoEn: e.creado_en })),
  };
}
