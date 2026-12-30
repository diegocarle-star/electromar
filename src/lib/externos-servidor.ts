import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { adjuntosDeChat } from "@/lib/chat/adjuntos-servidor";
import {
  contarConsultasConMensajesNuevos,
  type DetalleConsultaExterna,
  type EstadoConsultaExterna,
  type EventoConsultaExterna,
  type LadoConsulta,
  type MensajeConsultaExterna,
  type ResumenConsultaExterna,
} from "@/lib/externos/estado";
import { VERSION_AVISO_EXTERNO } from "@/lib/externos/textos";

type Fila = Record<string, unknown>;

export type ExternoOpcion = {
  id: number;
  nombre: string;
  activo: boolean;
};

function normalizarResumen(r: Fila): ResumenConsultaExterna {
  return {
    id: Number(r.id),
    externo_id: Number(r.externo_id),
    externo_nombre: typeof r.externo_nombre === "string" ? r.externo_nombre : undefined,
    asunto: String(r.asunto ?? ""),
    abierta_por_nombre: String(r.abierta_por_nombre ?? ""),
    abierta_desde: (r.abierta_desde === "interno" ? "interno" : "externo") as LadoConsulta,
    estado: (r.estado === "finalizada" ? "finalizada" : "abierta") as EstadoConsultaExterna,
    nombre_expediente: typeof r.nombre_expediente === "string" ? r.nombre_expediente : null,
    finalizada_por_nombre: typeof r.finalizada_por_nombre === "string" ? r.finalizada_por_nombre : null,
    finalizada_en: typeof r.finalizada_en === "string" ? r.finalizada_en : null,
    ultimo_mensaje_en: String(r.ultimo_mensaje_en ?? ""),
    ultimo_mensaje_de: (r.ultimo_mensaje_de === "interno" ? "interno" : "externo") as LadoConsulta,
    creado_en: String(r.creado_en ?? ""),
    visto_en: typeof r.visto_en === "string" ? r.visto_en : null,
    puede_responder: typeof r.puede_responder === "boolean" ? r.puede_responder : undefined,
  };
}

function armarDetalle(crudo: Fila, adjuntosPorMensaje: Awaited<ReturnType<typeof adjuntosDeChat>>): DetalleConsultaExterna {
  const c = (crudo.consulta ?? {}) as Fila;
  const msgs = Array.isArray(crudo.mensajes) ? (crudo.mensajes as Fila[]) : [];
  const evts = Array.isArray(crudo.eventos) ? (crudo.eventos as Fila[]) : [];

  const mensajes: MensajeConsultaExterna[] = msgs.map((m) => {
    const id = Number(m.id);
    const adjunto = adjuntosPorMensaje.get(id);
    return {
      id,
      lado: (m.lado === "interno" ? "interno" : "externo") as LadoConsulta,
      autor_id: typeof m.autor_id === "string" ? m.autor_id : null,
      autor_nombre: String(m.autor_nombre ?? ""),
      texto: String(m.texto ?? ""),
      creado_en: String(m.creado_en ?? ""),
      ...(adjunto ? { adjunto } : {}),
    };
  });

  const eventos: EventoConsultaExterna[] = evts.map((ev) => ({
    id: Number(ev.id),
    tipo: (ev.tipo === "finalizada" || ev.tipo === "reabierta" ? ev.tipo : "abierta") as EventoConsultaExterna["tipo"],
    lado: (ev.lado === "interno" ? "interno" : "externo") as LadoConsulta,
    actor_id: typeof ev.actor_id === "string" ? ev.actor_id : null,
    actor_nombre: String(ev.actor_nombre ?? ""),
    detalle: typeof ev.detalle === "string" ? ev.detalle : null,
    creado_en: String(ev.creado_en ?? ""),
  }));

  return {
    consulta: {
      ...normalizarResumen(c),
      resumen: typeof c.resumen === "string" ? c.resumen : null,
      abierta_por: typeof c.abierta_por === "string" ? c.abierta_por : null,
      finalizada_por: typeof c.finalizada_por === "string" ? c.finalizada_por : null,
    },
    mensajes,
    eventos,
  };
}

// =====================================================================
// Lado usuario externo (/externo)
// =====================================================================

export const aceptoPrivacidadExterna = cache(async (perfilId: string): Promise<boolean> => {
  if (!perfilId) return false;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("externo_aceptaciones")
    .select("version")
    .eq("perfil_id", perfilId)
    .eq("version", VERSION_AVISO_EXTERNO)
    .maybeSingle();
  if (error) return false;
  return Boolean(data);
});

export async function listarConsultasExterno(): Promise<ResumenConsultaExterna[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_consultas_externas_externo");
  if (error) {
    console.error("listar_consultas_externas_externo:", error.code ?? "sin_codigo");
    return [];
  }
  return ((data ?? []) as Fila[]).map(normalizarResumen);
}

export async function obtenerDetalleConsultaExterno(id: number): Promise<DetalleConsultaExterna | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  const [{ data, error }, adjuntos] = await Promise.all([
    supabase.rpc("detalle_consulta_externa_externo", { p_id: id }),
    adjuntosDeChat("externa", id),
  ]);
  if (error || !data) return null;
  return armarDetalle(data as Fila, adjuntos);
}

// =====================================================================
// Lado Pensando Salud (/consultas-externas y menú lateral)
// =====================================================================

export const listarConsultasInterno = cache(async (): Promise<ResumenConsultaExterna[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("listar_consultas_externas_interno");
  if (error) return [];
  return ((data ?? []) as Fila[]).map(normalizarResumen);
});

export async function contarMensajesExternosMenu(): Promise<number> {
  const lista = await listarConsultasInterno();
  return contarConsultasConMensajesNuevos(lista, "interno");
}

export async function obtenerDetalleConsultaInterno(id: number): Promise<DetalleConsultaExterna | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const supabase = await createClient();
  const [{ data, error }, adjuntos] = await Promise.all([
    supabase.rpc("detalle_consulta_externa_interno", { p_id: id }),
    adjuntosDeChat("externa", id),
  ]);
  if (error || !data) return null;
  return armarDetalle(data as Fila, adjuntos);
}

// Organizaciones asignadas al usuario actual (activas para abrir consultas nuevas).
export async function misExternosAsignados(perfilId: string): Promise<ExternoOpcion[]> {
  if (!perfilId) return [];
  const supabase = await createClient();
  const { data: resp, error: errResp } = await supabase
    .from("externo_responsables")
    .select("externo_id")
    .eq("perfil_id", perfilId);
  if (errResp || !resp || resp.length === 0) return [];

  const ids = resp.map((r) => Number(r.externo_id)).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return [];

  const { data: orgs, error: errOrgs } = await supabase
    .from("externos")
    .select("id, nombre, activo")
    .in("id", ids)
    .order("nombre");
  if (errOrgs || !orgs) return [];

  return orgs.map((o) => ({
    id: Number(o.id),
    nombre: String(o.nombre ?? ""),
    activo: Boolean(o.activo),
  }));
}

// Todas las organizaciones externas (para filtros de admin/responsables y ABM de Usuarios).
export async function todosLosExternos(): Promise<ExternoOpcion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("externos").select("id, nombre, activo").order("nombre");
  if (error || !data) return [];
  return data.map((o) => ({
    id: Number(o.id),
    nombre: String(o.nombre ?? ""),
    activo: Boolean(o.activo),
  }));
}
