import "server-only";

// Capa server-only de Horarios (Task 5, /admin/horarios). Lecturas con
// columnas explícitas; la ESCRITURA va por las RPC horario_* / feriado_*
// (security definer; permiso admin en la base). Sin PII en logs; sin datos
// de afiliados. Siempre con la sesión de quien consulta: RLS vuelve a
// controlar; acá se piden solo datos de personal (nombre/usuario), no datos
// de salud.

import { createClient } from "@/lib/supabase/server";
import { horaMinuto } from "@/lib/presencia/fechas";
import type { HorarioDiaForm } from "@/lib/presencia/horario-fecha";

// ---------- Tipos ----------

export type HorarioLista = {
  id: number;
  nombre: string;
  tolerancia_llegada_min: number;
  tolerancia_salida_min: number;
  almuerzo_desde: string | null; // "HH:MM"
  almuerzo_hasta: string | null; // "HH:MM"
  descontar_almuerzo: boolean;
  dias: HorarioDiaForm[]; // dia 1–7, entrada/salida "HH:MM"
};

export type PerfilParaHorario = {
  id: string;
  nombre: string;
  usuario: string;
  areas: string[]; // nombres de área
};

export type AreaOpcion = { id: number; nombre: string };

export type AsignacionLista = {
  perfil_id: string;
  perfil_nombre: string;
  perfil_usuario: string;
  horario_id: number;
  horario_nombre: string;
  valid_from: string; // YYYY-MM-DD inclusive
  valid_to: string | null; // YYYY-MM-DD EXCLUSIVO; null = sin fin
};

export type TipoExcepcion = "trabaja" | "libre" | "feriado";

export type ExcepcionLista = {
  perfil_id: string;
  perfil_nombre: string;
  fecha: string; // YYYY-MM-DD
  tipo: TipoExcepcion;
  entrada: string | null; // "HH:MM" solo si tipo = trabaja
  salida: string | null;
};

export type FeriadoLista = { fecha: string; motivo: string | null };

// ---------- Utilidades ----------

function errorCorto(consulta: string, error: { code?: string | null } | null): Error {
  // Nunca se loguea el mensaje de la base (puede contener datos); solo el código.
  return new Error(`${consulta}: ${error?.code ?? "sin_codigo"}`);
}

function tiempoONull(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  return horaMinuto(valor);
}

function fechaISO(valor: unknown): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor !== "string") return "";
  return valor.slice(0, 10);
}

function numero(valor: unknown, defecto = 0): number {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(n) ? n : defecto;
}

function idNumero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ---------- Horarios ----------

export async function getHorarios(): Promise<HorarioLista[]> {
  const supabase = await createClient();

  const horariosRes = await supabase
    .from("horarios")
    .select("id, nombre, tolerancia_llegada_min, tolerancia_salida_min, almuerzo_desde, almuerzo_hasta, descontar_almuerzo, archivado_en")
    .is("archivado_en", null)
    .order("nombre");
  if (horariosRes.error) throw errorCorto("horarios", horariosRes.error);

  const horarios = (horariosRes.data ?? []) as Record<string, unknown>[];
  const ids = horarios.map((h) => idNumero(h.id)).filter((n): n is number => n != null);
  if (ids.length === 0) return [];

  const diasRes = await supabase
    .from("horario_dias")
    .select("horario_id, dia, entrada, salida")
    .in("horario_id", ids)
    .order("dia");
  if (diasRes.error) throw errorCorto("horario_dias", diasRes.error);

  const diasPorHorario = new Map<number, HorarioDiaForm[]>();
  for (const d of (diasRes.data ?? []) as Record<string, unknown>[]) {
    const horarioId = idNumero(d.horario_id);
    const dia = numero(d.dia);
    if (horarioId == null || dia < 1 || dia > 7) continue;
    const lista = diasPorHorario.get(horarioId) ?? [];
    lista.push({
      dia,
      entrada: typeof d.entrada === "string" ? horaMinuto(d.entrada) : "",
      salida: typeof d.salida === "string" ? horaMinuto(d.salida) : "",
    });
    diasPorHorario.set(horarioId, lista);
  }

  const salida: HorarioLista[] = [];
  for (const h of horarios) {
    const id = idNumero(h.id);
    if (id == null) continue;
    salida.push({
      id,
      nombre: typeof h.nombre === "string" ? h.nombre : "",
      tolerancia_llegada_min: numero(h.tolerancia_llegada_min),
      tolerancia_salida_min: numero(h.tolerancia_salida_min),
      almuerzo_desde: tiempoONull(h.almuerzo_desde),
      almuerzo_hasta: tiempoONull(h.almuerzo_hasta),
      descontar_almuerzo: h.descontar_almuerzo === true,
      dias: diasPorHorario.get(id) ?? [],
    });
  }
  return salida;
}

// ---------- Personas y áreas ----------

export async function getPerfilesParaHorarios(): Promise<PerfilParaHorario[]> {
  const supabase = await createClient();

  const [perfilesRes, paRes, areasRes] = await Promise.all([
    supabase.from("perfiles").select("id, nombre, usuario").eq("activo", true).eq("tipo", "interno").order("nombre"),
    supabase.from("perfil_areas").select("perfil_id, area_id"),
    supabase.from("areas").select("id, nombre").order("nombre"),
  ]);
  if (perfilesRes.error) throw errorCorto("perfiles", perfilesRes.error);
  if (paRes.error) throw errorCorto("perfil_areas", paRes.error);
  if (areasRes.error) throw errorCorto("areas", areasRes.error);

  const nombreArea = new Map<number, string>();
  for (const a of (areasRes.data ?? []) as Record<string, unknown>[]) {
    const id = idNumero(a.id);
    if (id != null) nombreArea.set(id, typeof a.nombre === "string" ? a.nombre : "");
  }

  const areasPorPerfil = new Map<string, string[]>();
  for (const pa of (paRes.data ?? []) as Record<string, unknown>[]) {
    const perfilId = typeof pa.perfil_id === "string" ? pa.perfil_id : null;
    const areaId = idNumero(pa.area_id);
    if (!perfilId || areaId == null) continue;
    const nombre = nombreArea.get(areaId);
    if (!nombre) continue;
    const lista = areasPorPerfil.get(perfilId) ?? [];
    lista.push(nombre);
    areasPorPerfil.set(perfilId, lista);
  }

  return ((perfilesRes.data ?? []) as Record<string, unknown>[]).map((p) => {
    const id = typeof p.id === "string" ? p.id : "";
    const usuario = typeof p.usuario === "string" ? p.usuario : "";
    return {
      id,
      nombre: (typeof p.nombre === "string" && p.nombre.trim()) || usuario,
      usuario,
      areas: (areasPorPerfil.get(id) ?? []).sort((a, b) => a.localeCompare(b)),
    };
  });
}

export async function getAreas(): Promise<AreaOpcion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("areas").select("id, nombre").order("nombre");
  if (error) throw errorCorto("areas", error);
  const areas: AreaOpcion[] = [];
  for (const a of (data ?? []) as Record<string, unknown>[]) {
    const id = idNumero(a.id);
    if (id == null) continue;
    areas.push({ id, nombre: typeof a.nombre === "string" ? a.nombre : "" });
  }
  return areas;
}

// ---------- Asignaciones ----------

export async function getAsignaciones(): Promise<AsignacionLista[]> {
  const supabase = await createClient();

  const [asignacionesRes, perfilesRes, horariosRes] = await Promise.all([
    supabase.from("horario_asignaciones").select("perfil_id, horario_id, valid_from, valid_to").order("valid_from", { ascending: false }),
    supabase.from("perfiles").select("id, nombre, usuario"),
    supabase.from("horarios").select("id, nombre"),
  ]);
  if (asignacionesRes.error) throw errorCorto("horario_asignaciones", asignacionesRes.error);
  if (perfilesRes.error) throw errorCorto("perfiles", perfilesRes.error);
  if (horariosRes.error) throw errorCorto("horarios", horariosRes.error);

  const perfilPorId = new Map<string, { nombre: string; usuario: string }>();
  for (const p of (perfilesRes.data ?? []) as Record<string, unknown>[]) {
    if (typeof p.id !== "string") continue;
    const usuario = typeof p.usuario === "string" ? p.usuario : "";
    perfilPorId.set(p.id, {
      nombre: (typeof p.nombre === "string" && p.nombre.trim()) || usuario,
      usuario,
    });
  }

  const horarioPorId = new Map<number, string>();
  for (const h of (horariosRes.data ?? []) as Record<string, unknown>[]) {
    const id = idNumero(h.id);
    if (id != null) horarioPorId.set(id, typeof h.nombre === "string" ? h.nombre : "");
  }

  const salida: AsignacionLista[] = [];
  for (const a of (asignacionesRes.data ?? []) as Record<string, unknown>[]) {
    const perfilId = typeof a.perfil_id === "string" ? a.perfil_id : "";
    const horarioId = idNumero(a.horario_id);
    const validFrom = fechaISO(a.valid_from);
    if (!perfilId || horarioId == null || !validFrom) continue;
    const perfil = perfilPorId.get(perfilId);
    salida.push({
      perfil_id: perfilId,
      perfil_nombre: perfil?.nombre ?? "",
      perfil_usuario: perfil?.usuario ?? "",
      horario_id: horarioId,
      horario_nombre: horarioPorId.get(horarioId) ?? "",
      valid_from: validFrom,
      valid_to: a.valid_to == null ? null : fechaISO(a.valid_to),
    });
  }
  // Por persona y fecha, nombre alfabético.
  salida.sort((a, b) => a.perfil_nombre.localeCompare(b.perfil_nombre) || a.valid_from.localeCompare(b.valid_from));
  return salida;
}

// ---------- Excepciones ----------

export async function getExcepciones(): Promise<ExcepcionLista[]> {
  const supabase = await createClient();

  const [excepcionesRes, perfilesRes] = await Promise.all([
    supabase.from("horario_excepciones").select("perfil_id, fecha, tipo, entrada, salida").order("fecha", { ascending: false }),
    supabase.from("perfiles").select("id, nombre, usuario"),
  ]);
  if (excepcionesRes.error) throw errorCorto("horario_excepciones", excepcionesRes.error);
  if (perfilesRes.error) throw errorCorto("perfiles", perfilesRes.error);

  const perfilPorId = new Map<string, string>();
  for (const p of (perfilesRes.data ?? []) as Record<string, unknown>[]) {
    if (typeof p.id !== "string") continue;
    const usuario = typeof p.usuario === "string" ? p.usuario : "";
    perfilPorId.set(p.id, (typeof p.nombre === "string" && p.nombre.trim()) || usuario);
  }

  const salida: ExcepcionLista[] = [];
  for (const e of (excepcionesRes.data ?? []) as Record<string, unknown>[]) {
    const perfilId = typeof e.perfil_id === "string" ? e.perfil_id : "";
    const fecha = fechaISO(e.fecha);
    const tipo = e.tipo;
    if (!perfilId || !fecha) continue;
    if (tipo !== "trabaja" && tipo !== "libre" && tipo !== "feriado") continue;
    salida.push({
      perfil_id: perfilId,
      perfil_nombre: perfilPorId.get(perfilId) ?? "",
      fecha,
      tipo,
      entrada: tipo === "trabaja" ? tiempoONull(e.entrada) : null,
      salida: tipo === "trabaja" ? tiempoONull(e.salida) : null,
    });
  }
  return salida;
}

// ---------- Feriados ----------

export async function getFeriados(): Promise<FeriadoLista[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("feriados").select("fecha, motivo").order("fecha", { ascending: false });
  if (error) throw errorCorto("feriados", error);

  const salida: FeriadoLista[] = [];
  for (const f of (data ?? []) as Record<string, unknown>[]) {
    const fecha = fechaISO(f.fecha);
    if (!fecha) continue;
    salida.push({ fecha, motivo: typeof f.motivo === "string" && f.motivo.trim() ? f.motivo : null });
  }
  return salida;
}
