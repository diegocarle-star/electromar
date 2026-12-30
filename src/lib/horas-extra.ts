import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { adjuntosDeChat } from "@/lib/chat/adjuntos-servidor";
import { tieneMensajeNuevoHoraExtra } from "@/lib/horas-extra/calculos";
import type { MensajeDeHoraExtra } from "@/lib/horas-extra/mensajes";
import type { AvisosHorasExtra, EstadoHoraExtra, EventoHoraExtra, HoraExtra, TipoEventoHoraExtra } from "@/lib/horas-extra/tipos";

// Lecturas de Horas extra (server-only, siempre con la sesión de quien mira).
// RLS decide qué filas ve cada usuario: propio (activo) o todos (admin activo).
// Nunca se loguean nombres ni descripciones: solo códigos de error.

const COLUMNAS_HE =
  "id, perfil_id, autor_nombre, fecha, hora_desde, hora_hasta, cruza_medianoche, inicio_en, fin_en, duracion_min, tarea, solicitado_por, observaciones, estado, retroactiva, resuelto_por, resuelto_por_nombre, resuelto_en, motivo_resolucion, rendicion_texto, rendida_en, anulada_por, anulada_por_nombre, anulada_en, motivo_anulacion, ultimo_mensaje_en, ultimo_mensaje_de, visto_por_usuario_en, visto_por_admin_en, creado_en, actualizado_en";

type FilaHE = {
  id: number | string;
  perfil_id: string;
  autor_nombre: string | null;
  fecha: string;
  hora_desde: string;
  hora_hasta: string;
  cruza_medianoche: boolean;
  inicio_en: string;
  fin_en: string;
  duracion_min: number | string;
  tarea: string;
  solicitado_por: string | null;
  observaciones: string | null;
  estado: string;
  retroactiva: boolean;
  resuelto_por: string | null;
  resuelto_por_nombre: string | null;
  resuelto_en: string | null;
  motivo_resolucion: string | null;
  rendicion_texto: string | null;
  rendida_en: string | null;
  anulada_por: string | null;
  anulada_por_nombre: string | null;
  anulada_en: string | null;
  motivo_anulacion: string | null;
  ultimo_mensaje_en: string | null;
  ultimo_mensaje_de: string | null;
  visto_por_usuario_en: string | null;
  visto_por_admin_en: string | null;
  creado_en: string;
  actualizado_en: string;
};

const aHoraExtra = (f: FilaHE): HoraExtra => ({
  id: Number(f.id),
  perfilId: f.perfil_id,
  autorNombre: f.autor_nombre,
  fecha: String(f.fecha).slice(0, 10),
  horaDesde: String(f.hora_desde),
  horaHasta: String(f.hora_hasta),
  cruzaMedianoche: Boolean(f.cruza_medianoche),
  inicioEn: f.inicio_en,
  finEn: f.fin_en,
  duracionMin: Number(f.duracion_min),
  tarea: f.tarea,
  solicitadoPor: f.solicitado_por,
  observaciones: f.observaciones,
  estado: f.estado as EstadoHoraExtra,
  retroactiva: Boolean(f.retroactiva),
  resueltoPor: f.resuelto_por,
  resueltoPorNombre: f.resuelto_por_nombre,
  resueltoEn: f.resuelto_en,
  motivoResolucion: f.motivo_resolucion,
  rendicionTexto: f.rendicion_texto,
  rendidaEn: f.rendida_en,
  anuladaPor: f.anulada_por,
  anuladaPorNombre: f.anulada_por_nombre,
  anuladaEn: f.anulada_en,
  motivoAnulacion: f.motivo_anulacion,
  ultimoMensajeEn: f.ultimo_mensaje_en,
  ultimoMensajeDe: f.ultimo_mensaje_de as HoraExtra["ultimoMensajeDe"],
  vistoPorUsuarioEn: f.visto_por_usuario_en,
  vistoPorAdminEn: f.visto_por_admin_en,
  creadoEn: f.creado_en,
  actualizadoEn: f.actualizado_en,
});

export const SIN_AVISOS_HORAS_EXTRA: AvisosHorasExtra = {
  resolucionesUsuario: [],
  pendientesRendir: [],
  mensajesNuevosMios: 0,
  pendientesAdmin: [],
  rendicionesRecientes: [],
  mensajesNuevosAdmin: 0,
};

export async function getMisHorasExtra(usuarioId: string): Promise<HoraExtra[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("horas_extra")
    .select(COLUMNAS_HE)
    .eq("perfil_id", usuarioId)
    .order("fecha", { ascending: false })
    .order("id", { ascending: false })
    .limit(500);

  if (error) {
    console.error("getMisHorasExtra:", error.code ?? "sin código");
    return [];
  }
  return ((data ?? []) as FilaHE[]).map(aHoraExtra);
}

export async function getHorasExtraAdmin(): Promise<HoraExtra[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("horas_extra")
    .select(COLUMNAS_HE)
    .order("fecha", { ascending: false })
    .order("id", { ascending: false })
    .limit(1000);

  if (error) {
    console.error("getHorasExtraAdmin:", error.code ?? "sin código");
    return [];
  }
  return ((data ?? []) as FilaHE[]).map(aHoraExtra);
}

export type DetalleHoraExtra = {
  horaExtra: HoraExtra;
  eventos: EventoHoraExtra[];
};

export async function getHoraExtraDetalle(
  id: number,
  opciones?: { soloDe?: string },
): Promise<DetalleHoraExtra | null> {
  const supabase = await createClient();
  let query = supabase.from("horas_extra").select(COLUMNAS_HE).eq("id", id);
  if (opciones?.soloDe) query = query.eq("perfil_id", opciones.soloDe);
  const { data: fila, error } = await query.maybeSingle();

  if (error) {
    console.error("getHoraExtraDetalle:", error.code ?? "sin código");
    return null;
  }
  if (!fila) return null;

  const { data: evs, error: evError } = await supabase
    .from("hora_extra_eventos")
    .select("id, hora_extra_id, tipo, motivo, autor_id, autor_nombre, creado_en")
    .eq("hora_extra_id", id)
    .order("creado_en", { ascending: true })
    .order("id", { ascending: true });

  if (evError) {
    console.error("getHoraExtraDetalle eventos:", evError.code ?? "sin código");
  }

  return {
    horaExtra: aHoraExtra(fila as FilaHE),
    eventos: (evs ?? []).map((e) => ({
      id: Number(e.id),
      horaExtraId: Number(e.hora_extra_id),
      tipo: e.tipo as TipoEventoHoraExtra,
      motivo: e.motivo as string | null,
      autorId: e.autor_id as string | null,
      autorNombre: e.autor_nombre as string | null,
      creadoEn: e.creado_en as string,
    })),
  };
}

export async function getMensajesHoraExtra(horaExtraId: number): Promise<MensajeDeHoraExtra[]> {
  const supabase = await createClient();
  const [{ data, error }, adjuntos] = await Promise.all([
    supabase
      .from("hora_extra_mensajes")
      .select("id, autor_id, autor_nombre, de_admin, texto, creado_en")
      .eq("hora_extra_id", horaExtraId)
      .order("creado_en", { ascending: true })
      .order("id", { ascending: true })
      .limit(1000),
    adjuntosDeChat("hora_extra", horaExtraId),
  ]);

  if (error) {
    console.error("getMensajesHoraExtra:", error.code ?? "sin código");
    return [];
  }

  return (data ?? []).map((m) => {
    const id = Number(m.id);
    const adjunto = adjuntos.get(id);
    return {
      id,
      autorId: m.autor_id as string | null,
      autorNombre: m.autor_nombre as string | null,
      deAdmin: Boolean(m.de_admin),
      texto: m.texto as string,
      creadoEn: m.creado_en as string,
      ...(adjunto ? { adjunto } : {}),
    };
  });
}

export async function getFeriadosFechas(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("feriados").select("fecha");
  if (error) {
    console.error("getFeriadosFechas:", error.code ?? "sin código");
    return new Set();
  }
  return new Set((data ?? []).map((f) => String(f.fecha).slice(0, 10)));
}

const leerVisiblesParaAvisos = cache(async (): Promise<HoraExtra[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("horas_extra")
    .select(COLUMNAS_HE)
    .order("actualizado_en", { ascending: false })
    .limit(500);
  if (error) {
    // Si la migración aún no existe en la base, no rompe el login/layout.
    return [];
  }
  return ((data ?? []) as FilaHE[]).map(aHoraExtra);
});

export async function contarHorasExtraMenu(
  usuarioId: string,
  esAdmin: boolean,
): Promise<{ mias: number; admin: number }> {
  try {
    const lista = await leerVisiblesParaAvisos();
    let mias = 0;
    let admin = 0;
    for (const h of lista) {
      if (h.perfilId === usuarioId) {
        if (h.estado === "aprobada" || tieneMensajeNuevoHoraExtra(h, "usuario")) {
          mias++;
        }
      } else if (esAdmin) {
        if (h.estado === "pendiente" || tieneMensajeNuevoHoraExtra(h, "admin")) {
          admin++;
        }
      }
    }
    return { mias, admin };
  } catch {
    return { mias: 0, admin: 0 };
  }
}

const VENTANA_AVISO_MS = 72 * 60 * 60 * 1000;

export async function avisosDeHorasExtra(
  usuarioId: string,
  esAdmin: boolean,
  ahora: Date,
): Promise<AvisosHorasExtra> {
  try {
    const lista = await leerVisiblesParaAvisos();
    const limite = ahora.getTime() - VENTANA_AVISO_MS;

    const resolucionesUsuario: HoraExtra[] = [];
    const pendientesRendir: HoraExtra[] = [];
    let mensajesNuevosMios = 0;

    const pendientesAdmin: HoraExtra[] = [];
    const rendicionesRecientes: HoraExtra[] = [];
    let mensajesNuevosAdmin = 0;

    for (const h of lista) {
      if (h.perfilId === usuarioId) {
        if (tieneMensajeNuevoHoraExtra(h, "usuario")) mensajesNuevosMios++;
        if (h.estado === "aprobada") {
          pendientesRendir.push(h);
        }
        const tAct = Date.parse(h.actualizadoEn);
        if (
          (h.estado === "rechazada" || h.estado === "anulada") &&
          Number.isFinite(tAct) &&
          tAct >= limite
        ) {
          resolucionesUsuario.push(h);
        }
      } else if (esAdmin) {
        if (tieneMensajeNuevoHoraExtra(h, "admin")) mensajesNuevosAdmin++;
        if (h.estado === "pendiente") {
          pendientesAdmin.push(h);
        } else if (h.estado === "rendida" && h.rendidaEn) {
          const tRen = Date.parse(h.rendidaEn);
          if (Number.isFinite(tRen) && tRen >= limite) {
            rendicionesRecientes.push(h);
          }
        }
      }
    }

    return {
      resolucionesUsuario,
      pendientesRendir,
      mensajesNuevosMios,
      pendientesAdmin,
      rendicionesRecientes,
      mensajesNuevosAdmin,
    };
  } catch {
    return SIN_AVISOS_HORAS_EXTRA;
  }
}
