import "server-only";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";
import type {
  EstadoDia,
  Excepcion,
  HorarioAsignacion,
  HorarioDia,
  HorarioDelDia,
  SesionCruda,
} from "@/lib/presencia/tipos";
import { esFechaISO, hoyEnZona, sumarDiasISO, zonedDateTimeToUtc } from "@/lib/presencia/fechas";
import { leerTodasLasFilas } from "@/lib/presencia/paginar";
import { presenciaActiva } from "@/lib/presencia/activacion";
import { fechasPorCalcular, primerDiaConActividad, type DiaGuardado } from "@/lib/presencia/pendientes";
import { resolverHorarioFecha } from "@/lib/presencia/horario-fecha";
import {
  materializar,
  type FilaDiaria,
  type HorarioDelDiaPorFecha,
} from "@/lib/presencia/materializar";

// Capa server-only de Presencia. Toda escritura pasa por las RPC `presencia_*`
// (security definer; perfil_id sale de auth.uid(), nunca del cliente). Sin PII
// en logs. Los cálculos de estados/cortes/almuerzo/% viven en src/lib/presencia/;
// acá solo se arma lo que necesita cada RPC y se verifica la ventana del día.

export type FuentePresencia = "gps" | "ip" | "ninguna";

export type DatosUbicacion = {
  ip?: string | null;
  ciudad?: string | null;
  provincia?: string | null;
  pais?: string | null;
  lat?: number | null;
  lng?: number | null;
  fuente?: FuentePresencia;
};

export type DatosUbicacionRpc = {
  ip: string | null;
  ciudad: string | null;
  provincia: string | null;
  pais: string | null;
  lat: number | null;
  lng: number | null;
  fuente: FuentePresencia;
};

function textoONull(valor: unknown, max = 120): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio.slice(0, max) : null;
}

function numeroONull(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

// ---------------------------------------------------------------------
// RPC básicas (Task 1) + aceptación de privacidad
// ---------------------------------------------------------------------

export async function iniciar(datos: DatosUbicacionRpc): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("presencia_iniciar", {
    p_ip: textoONull(datos.ip, 80),
    p_ciudad: textoONull(datos.ciudad),
    p_provincia: textoONull(datos.provincia),
    p_pais: textoONull(datos.pais),
    p_lat: numeroONull(datos.lat),
    p_lng: numeroONull(datos.lng),
    p_fuente: datos.fuente,
  });
  if (error) throw new Error("presencia_iniciar_error");
  // El gate diario (spec §5) lo dispara la Server Action con `after()`, solo
  // si quien entra es admin: acá no se lanza nada suelto.
}

export async function latida(entrada: { visible: boolean; lat: number | null; lng: number | null }): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("presencia_latida", {
    p_visible: entrada.visible,
    p_lat: numeroONull(entrada.lat),
    p_lng: numeroONull(entrada.lng),
  });
  return !error;
}

export async function cerrar(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("presencia_cerrar");
  if (error) throw new Error("presencia_cerrar_error");
}

export async function acepta(version: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("presencia_acepta", { p_version: version });
  if (error) throw new Error("presencia_acepta_error");
}

// ---------------------------------------------------------------------
// ¿Estamos dentro de la ventana del día (con tolerancias)?
// ---------------------------------------------------------------------

type Fila = Record<string, unknown>;

function fechaISO(valor: unknown): string | null {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor !== "string" || !valor) return null;
  return valor.slice(0, 10);
}

function numero(valor: unknown, defecto = 0): number {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : defecto;
}

function idNumero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

function enVentanaDelDia(horario: Extract<HorarioDelDia, { tipo: "trabaja" }>, fecha: string, ahoraMs: number): boolean {
  const inicio =
    zonedDateTimeToUtc(fecha, horario.entrada) - horario.tolerancia_llegada_min * 60_000;
  const fin = zonedDateTimeToUtc(fecha, horario.salida) + horario.tolerancia_salida_min * 60_000;
  return Number.isFinite(inicio) && Number.isFinite(fin) && ahoraMs >= inicio && ahoraMs <= fin;
}

// =====================================================================
// Task 6: materialización diaria + lecturas de reportes
// =====================================================================

function errorCorto(codigo: string): Error {
  return Object.assign(new Error(codigo), { code: codigo });
}

function codigoError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const e = error as { code?: unknown; cause?: { code?: unknown } };
    if (typeof e.code === "string" && e.code) return e.code;
    if (typeof e.code === "number") return String(e.code);
    if (typeof e.cause?.code === "string" && e.cause.code) return e.cause.code;
  }
  return "sin_codigo";
}

type SupabasePresencia = Awaited<ReturnType<typeof createClient>>;

type AsignacionCargada = HorarioAsignacion & { creado_en: string | null };

type ContextoHorarioCrudo = {
  asignacionesPorPerfil: Map<string, AsignacionCargada[]>;
  excepcionesPorPerfil: Map<string, Excepcion[]>;
  dias: HorarioDia[];
  feriados: string[];
};

function fechaValida(valor: unknown): valor is string {
  return typeof valor === "string" && esFechaISO(valor.slice(0, 10));
}

function fechaDia(valor: unknown): string | null {
  const f = fechaISO(valor);
  return f && esFechaISO(f) ? f : null;
}

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor ? valor : null;
}

async function cargarContextoHorario(supabase: SupabasePresencia, perfilIds: string[]): Promise<ContextoHorarioCrudo> {
  const vacio: ContextoHorarioCrudo = { asignacionesPorPerfil: new Map(), excepcionesPorPerfil: new Map(), dias: [], feriados: [] };
  if (perfilIds.length === 0) return vacio;

  // Todo paginado: una lectura cortada a 1000 filas guardaría ausencias falsas.
  const [asignacionesCrudas, horariosCrudos, diasCrudos, excepcionesCrudas, feriadosCrudos] = await Promise.all([
    leerTodasLasFilas(
      (desde, hasta) =>
        supabase.from("horario_asignaciones").select("perfil_id, horario_id, valid_from, valid_to, creado_en").in("perfil_id", perfilIds).order("perfil_id", { ascending: true }).order("valid_from", { ascending: true }).range(desde, hasta),
      "horario_asignaciones_error",
    ),
    leerTodasLasFilas(
      (desde, hasta) =>
        supabase.from("horarios").select("id, tolerancia_llegada_min, tolerancia_salida_min, almuerzo_desde, almuerzo_hasta, descontar_almuerzo").order("id", { ascending: true }).range(desde, hasta),
      "horarios_error",
    ),
    leerTodasLasFilas(
      (desde, hasta) =>
        supabase.from("horario_dias").select("horario_id, dia, entrada, salida").order("horario_id", { ascending: true }).order("dia", { ascending: true }).range(desde, hasta),
      "horario_dias_error",
    ),
    leerTodasLasFilas(
      (desde, hasta) =>
        supabase.from("horario_excepciones").select("perfil_id, fecha, tipo, entrada, salida").in("perfil_id", perfilIds).order("perfil_id", { ascending: true }).order("fecha", { ascending: true }).range(desde, hasta),
      "horario_excepciones_error",
    ),
    leerTodasLasFilas(
      (desde, hasta) =>
        supabase.from("feriados").select("fecha").order("fecha", { ascending: true }).range(desde, hasta),
      "feriados_error",
    ),
  ]);

  const horarioPorId = new Map<number, Fila>();
  for (const h of horariosCrudos) {
    const id = idNumero(h.id);
    if (id != null) horarioPorId.set(id, h);
  }

  const asignacionesPorPerfil = new Map<string, AsignacionCargada[]>();
  for (const a of asignacionesCrudas) {
    const perfilId = typeof a.perfil_id === "string" ? a.perfil_id : null;
    const horarioId = idNumero(a.horario_id);
    const validFrom = fechaDia(a.valid_from);
    if (!perfilId || horarioId == null || !validFrom) continue;
    const validTo = fechaDia(a.valid_to);
    const h = horarioPorId.get(horarioId);
    const lista = asignacionesPorPerfil.get(perfilId) ?? [];
    lista.push({
      perfil_id: perfilId,
      horario_id: horarioId,
      valid_from: validFrom,
      valid_to: validTo,
      creado_en: texto(a.creado_en),
      horario: h
        ? {
            tolerancia_llegada_min: numero(h.tolerancia_llegada_min),
            tolerancia_salida_min: numero(h.tolerancia_salida_min),
            almuerzo_desde: texto(h.almuerzo_desde),
            almuerzo_hasta: texto(h.almuerzo_hasta),
            descontar_almuerzo: h.descontar_almuerzo === true,
          }
        : null,
      tolerancia_llegada_min: numero(h?.tolerancia_llegada_min),
      tolerancia_salida_min: numero(h?.tolerancia_salida_min),
      almuerzo_desde: texto(h?.almuerzo_desde),
      almuerzo_hasta: texto(h?.almuerzo_hasta),
      descontar_almuerzo: h?.descontar_almuerzo === true,
    });
    asignacionesPorPerfil.set(perfilId, lista);
  }

  const dias: HorarioDia[] = [];
  for (const d of diasCrudos) {
    const horarioId = idNumero(d.horario_id);
    const dia = numero(d.dia);
    if (horarioId == null || dia < 1 || dia > 7) continue;
    dias.push({
      horario_id: horarioId,
      dia,
      entrada: typeof d.entrada === "string" ? d.entrada : "",
      salida: typeof d.salida === "string" ? d.salida : "",
    });
  }

  const excepcionesPorPerfil = new Map<string, Excepcion[]>();
  for (const e of excepcionesCrudas) {
    const perfilId = typeof e.perfil_id === "string" ? e.perfil_id : null;
    const fecha = fechaDia(e.fecha);
    const tipo = e.tipo;
    if (!perfilId || !fecha) continue;
    if (tipo !== "trabaja" && tipo !== "libre" && tipo !== "feriado") continue;
    const lista = excepcionesPorPerfil.get(perfilId) ?? [];
    lista.push({
      perfil_id: perfilId,
      fecha,
      tipo,
      entrada: typeof e.entrada === "string" ? e.entrada : null,
      salida: typeof e.salida === "string" ? e.salida : null,
    });
    excepcionesPorPerfil.set(perfilId, lista);
  }

  const feriados: string[] = [];
  for (const f of feriadosCrudos) {
    const fecha = fechaDia(f.fecha);
    if (fecha) feriados.push(fecha);
  }

  return { asignacionesPorPerfil, excepcionesPorPerfil, dias, feriados };
}

function horarioPorFecha(ctx: ContextoHorarioCrudo, perfilId: string, fechas: string[]): HorarioDelDiaPorFecha {
  const salida: HorarioDelDiaPorFecha = {};
  const asignaciones = ctx.asignacionesPorPerfil.get(perfilId) ?? [];
  const excepciones = ctx.excepcionesPorPerfil.get(perfilId) ?? [];
  for (const fecha of fechas) {
    salida[fecha] = resolverHorarioFecha(asignaciones, ctx.dias, excepciones, ctx.feriados, fecha);
  }
  return salida;
}

function rangoFechasISO(desde: string, hasta: string): string[] {
  if (!esFechaISO(desde) || !esFechaISO(hasta) || desde > hasta) return [];
  const salida: string[] = [];
  let cursor = desde;
  // Guarda contra bucles patológicos; 10 años de días.
  for (let i = 0; i < 4000 && cursor <= hasta; i++) {
    salida.push(cursor);
    cursor = sumarDiasISO(cursor, 1);
  }
  return salida;
}

// Primer instante (ISO) del día de Argentina `fecha`.
function inicioDelDiaIso(fecha: string): string {
  const ms = zonedDateTimeToUtc(fecha, "00:00");
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(0).toISOString();
}

// Sesiones de los perfiles desde el día `desdeFecha` (una sesión nunca dura
// más de un día calendario, así que alcanza con arrancar un día antes).
async function leerSesionesPresencia(supabase: SupabasePresencia, perfilIds: string[], desdeFecha?: string): Promise<SesionCruda[]> {
  if (perfilIds.length === 0) return [];
  const desdeIso = desdeFecha && esFechaISO(desdeFecha) ? inicioDelDiaIso(sumarDiasISO(desdeFecha, -1)) : null;
  const filas = await leerTodasLasFilas((desde, hasta) => {
    let consulta = supabase
      .from("presencia_sesiones")
      .select("id, perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at, active_seconds, inactive_seconds")
      .in("perfil_id", perfilIds);
    if (desdeIso) consulta = consulta.gte("started_at", desdeIso);
    return consulta.order("id", { ascending: true }).range(desde, hasta);
  }, "presencia_sesiones_error");
  return filas.map((s) => ({
    id: idNumero(s.id) ?? undefined,
    perfil_id: typeof s.perfil_id === "string" ? s.perfil_id : undefined,
    started_at: typeof s.started_at === "string" ? s.started_at : new Date(0).toISOString(),
    ended_at: typeof s.ended_at === "string" ? s.ended_at : null,
    last_heartbeat_at: typeof s.last_heartbeat_at === "string" ? s.last_heartbeat_at : null,
    last_visible_at: typeof s.last_visible_at === "string" ? s.last_visible_at : null,
    active_seconds: numero(s.active_seconds),
    inactive_seconds: numero(s.inactive_seconds),
  }));
}

// Días ya guardados (con cuándo se calcularon) de los perfiles entre dos fechas.
async function leerDiariaGuardada(
  supabase: SupabasePresencia,
  perfilIds: string[],
  desde: string,
  hasta: string,
): Promise<Map<string, DiaGuardado[]>> {
  const salida = new Map<string, DiaGuardado[]>();
  if (perfilIds.length === 0 || desde > hasta) return salida;
  const filas = await leerTodasLasFilas(
    (primera, ultima) =>
      supabase
        .from("presencia_diaria")
        .select("perfil_id, fecha, calculado_en")
        .in("perfil_id", perfilIds)
        .gte("fecha", desde)
        .lte("fecha", hasta)
        .order("perfil_id", { ascending: true })
        .order("fecha", { ascending: true })
        .range(primera, ultima),
    "presencia_diaria_error",
  );
  for (const f of filas) {
    const perfilId = typeof f.perfil_id === "string" ? f.perfil_id : null;
    const fecha = fechaDia(f.fecha);
    if (!perfilId || !fecha) continue;
    const lista = salida.get(perfilId) ?? [];
    lista.push({ fecha, calculado_en: typeof f.calculado_en === "string" ? f.calculado_en : null });
    salida.set(perfilId, lista);
  }
  return salida;
}

async function perfilIdsActivos(supabase: SupabasePresencia, perfilIds?: string[]): Promise<string[]> {
  let query = supabase.from("perfiles").select("id").eq("activo", true);
  if (perfilIds && perfilIds.length > 0) query = query.in("id", perfilIds);
  const { data, error } = await query;
  if (error) throw errorCorto("perfiles_error");
  const salida: string[] = [];
  for (const p of (data ?? []) as Fila[]) {
    if (typeof p.id === "string" && p.id) salida.push(p.id);
  }
  return [...new Set(salida)];
}

// Calcula (sin guardar) las filas de las fechas pedidas para cada perfil.
async function calcularFilasCon(
  supabase: SupabasePresencia,
  perfilIds: string[],
  fechas: string[],
  ahora: Date,
): Promise<FilaDiaria[]> {
  const ids = [...new Set(perfilIds.filter((id) => typeof id === "string" && id))];
  const fechaLista = [...new Set((fechas ?? []).filter((f) => typeof f === "string" && esFechaISO(f)))].sort();
  if (ids.length === 0 || fechaLista.length === 0) return [];

  const [ctx, sesionesTodas] = await Promise.all([
    cargarContextoHorario(supabase, ids),
    leerSesionesPresencia(supabase, ids, fechaLista[0]),
  ]);

  const filasSalida: FilaDiaria[] = [];
  for (const perfilId of ids) {
    const sesionesPerfil = sesionesTodas.filter((s) => s.perfil_id === perfilId);
    const horarios = horarioPorFecha(ctx, perfilId, fechaLista);
    const filas = materializar(sesionesPerfil, horarios, fechaLista, ahora).map((f) => ({ ...f, perfil_id: perfilId }));
    filasSalida.push(...filas);
  }
  return filasSalida;
}

async function guardarFilas(supabase: SupabasePresencia, filas: FilaDiaria[]): Promise<void> {
  if (filas.length === 0) return;
  const { error } = await supabase.rpc("presencia_guardar_diaria", { p_filas: filas });
  if (error) throw errorCorto("presencia_guardar_diaria_error");
}

async function materializarFechasCon(
  supabase: SupabasePresencia,
  perfilIds: string[],
  fechas: string[],
  ahora: Date,
): Promise<FilaDiaria[]> {
  const filas = await calcularFilasCon(supabase, perfilIds, fechas, ahora);
  await guardarFilas(supabase, filas);
  return filas;
}

// Materializa (upsert) las fechas pedidas por perfil. Público para recalcular
// `hoy`, reportes y verificaciones; las fechas inválidas se ignoran.
export async function materializarFechas(perfilIds: string[], fechas: string[]): Promise<FilaDiaria[]> {
  const supabase = await createClient();
  return materializarFechasCon(supabase, perfilIds, fechas, new Date());
}

export async function materializarHoy(perfilIds?: string[]): Promise<FilaDiaria[]> {
  const supabase = await createClient();
  const ids = await perfilIdsActivos(supabase, perfilIds);
  const hoy = hoyEnZona(new Date());
  return materializarFechasCon(supabase, ids, [hoy], new Date());
}

// Si se edita un horario / excepción / feriado, recalcular desde la fecha
// afectada hasta hoy. Best-effort desde los hooks de /admin/horarios.
// - `desde` inválida o en el futuro → nada que recalcular en el pasado; hoy
//   lo recalcula `materializarHoy` / el gate / la pantalla de reportes.
// - Sesiones y coordenadas se conservan para siempre (15/12), así que no se
//   recorta el recálculo a 90 días.
// - `materializarFechasCon` hace upsert; no se toca `presencia_diaria` ajena
//   (los perfiles pasados salen de la RPC de horarios; la base controla).
export async function recalcularDiarioDesde(perfilIds: string[], desde: string): Promise<void> {
  const ids = [...new Set((perfilIds ?? []).filter((id) => typeof id === "string" && id))];
  if (ids.length === 0 || !esFechaISO(desde)) return;

  const supabase = await createClient();
  const ahora = new Date();
  const hoy = hoyEnZona(ahora);
  if (desde > hoy) return;

  const [ctx, sesiones] = await Promise.all([
    cargarContextoHorario(supabase, ids),
    leerSesionesPresencia(supabase, ids),
  ]);
  const filas: FilaDiaria[] = [];
  for (const perfilId of ids) {
    const propias = sesiones.filter((s) => s.perfil_id === perfilId);
    const primerDia =
      primerDiaConActividad({ hoy, sesiones: propias, asignaciones: ctx.asignacionesPorPerfil.get(perfilId) ?? [] }) ?? hoy;
    const fechas = rangoFechasISO(primerDia > desde ? primerDia : desde, hoy);
    if (fechas.length === 0) continue;
    const horarios = horarioPorFecha(ctx, perfilId, fechas);
    filas.push(...materializar(propias, horarios, fechas, ahora).map((f) => ({ ...f, perfil_id: perfilId })));
  }
  await guardarFilas(supabase, filas);
}

// Best-effort para Server Actions de horarios: el cambio ya se guardó; si el
// recálculo falla, se registra solo el código y no se rompe la acción.
export async function recalcularDiarioDesdeSeguro(perfilIds: string[], desde: string): Promise<void> {
  try {
    await recalcularDiarioDesde(perfilIds, desde);
  } catch (error) {
    console.error("recalcularDiarioDesde:", codigoError(error));
  }
}

// Días cerrados a calcular por perfil: los que faltan y los que se guardaron
// el mismo día (fotos parciales), sin tope de retención (15/12: sesiones
// permanentes).
async function materializarDiasCerradosPendientes(supabase: SupabasePresencia, ahora: Date): Promise<void> {
  const ids = await perfilIdsActivos(supabase);
  if (ids.length === 0) return;

  const hoy = hoyEnZona(ahora);
  const ayer = sumarDiasISO(hoy, -1);

  const [ctx, sesiones, guardadas] = await Promise.all([
    cargarContextoHorario(supabase, ids),
    leerSesionesPresencia(supabase, ids),
    leerDiariaGuardada(supabase, ids, "2000-01-01", ayer),
  ]);

  const filasTotales: FilaDiaria[] = [];
  for (const perfilId of ids) {
    const sesionesPerfil = sesiones.filter((s) => s.perfil_id === perfilId);
    const primerDia = primerDiaConActividad({
      hoy,
      sesiones: sesionesPerfil,
      asignaciones: ctx.asignacionesPorPerfil.get(perfilId) ?? [],
    });
    const fechas = fechasPorCalcular({ hoy, primerDia, guardados: guardadas.get(perfilId) ?? [] });
    if (fechas.length === 0) continue;

    const horarios = horarioPorFecha(ctx, perfilId, fechas);
    const filas = materializar(sesionesPerfil, horarios, fechas, ahora).map((f) => ({ ...f, perfil_id: perfilId }));
    filasTotales.push(...filas);
  }

  await guardarFilas(supabase, filasTotales);
}

// Para /mi-jornada: hoy y los días cerrados faltantes o no definitivos de UNA
// persona, calculados en memoria con sus propias sesiones (RLS). No guarda
// nada: persistir `presencia_diaria` es cosa del admin.
export async function calcularDiasPropiosEnMemoria(perfilId: string, ahora: Date = new Date()): Promise<FilaDiaria[]> {
  const supabase = await createClient();
  const hoy = hoyEnZona(ahora);
  const ayer = sumarDiasISO(hoy, -1);

  const [ctx, sesiones, guardadas] = await Promise.all([
    cargarContextoHorario(supabase, [perfilId]),
    leerSesionesPresencia(supabase, [perfilId]),
    leerDiariaGuardada(supabase, [perfilId], "2000-01-01", ayer),
  ]);

  const primerDia = primerDiaConActividad({
    hoy,
    sesiones,
    asignaciones: ctx.asignacionesPorPerfil.get(perfilId) ?? [],
  });
  const fechas = [...fechasPorCalcular({ hoy, primerDia, guardados: guardadas.get(perfilId) ?? [] }), hoy];
  const horarios = horarioPorFecha(ctx, perfilId, fechas);
  return materializar(sesiones, horarios, fechas, ahora).map((f) => ({ ...f, perfil_id: perfilId }));
}

async function esAdminActivo(supabase: SupabasePresencia, perfilId: string): Promise<boolean> {
  const { data, error } = await supabase.from("perfiles").select("rol, activo").eq("id", perfilId).maybeSingle();
  if (error) throw errorCorto("perfiles_error");
  return data?.rol === "admin" && data?.activo === true;
}

// Gate diario. Corre como mucho una vez por día (`presencia_limpieza`), solo
// para admins (limpiar y guardar_diaria lo exigen en la base) y se dispara
// desde `iniciarPresencia` con `after()`. Los errores se atrapan y registran
// SOLO con código. Primero se materializa; recién si salió bien, se purga.
export async function materializarDiarioSiCorresponde(): Promise<void> {
  try {
    const supabase = await createClient();

    const { data } = await supabase.auth.getClaims();
    const perfilId = data?.claims?.sub;
    if (!perfilId) return;
    if (!(await esAdminActivo(supabase, perfilId))) return;

    const { data: yaCorrio, error: errorCheck } = await supabase.rpc("presencia_limpieza_hoy");
    if (errorCheck) throw errorCorto("presencia_limpieza_hoy_error");
    if (yaCorrio === true) return;

    await materializarDiasCerradosPendientes(supabase, new Date()); // si falla, no se purga

    const { error: errorLimpiar } = await supabase.rpc("presencia_limpiar");
    if (errorLimpiar) throw errorCorto("presencia_limpiar_error");
  } catch (error) {
    // Nunca rompe el flujo que la disparó; solo códigos, nada de PII.
    console.error("materializarDiarioSiCorresponde:", codigoError(error));
  }
}

// ---------------------------------------------------------------------
// presencia_reporte (admin; rango inclusivo)
// ---------------------------------------------------------------------

export type PerfilReporte = {
  id: string;
  nombre: string;
  usuario: string;
  area_ids: number[];
};

// Perfiles activos + áreas (para filtros y agregados). Sin PII en logs; solo
// datos de personal. RLS controla; la página ya verificó admin.
export async function perfilesParaReporte(): Promise<{ perfiles: PerfilReporte[]; areas: { id: number; nombre: string }[] }> {
  const supabase = await createClient();
  const [perfilesRes, paRes, areasRes] = await Promise.all([
    supabase.from("perfiles").select("id, nombre, usuario").eq("activo", true).order("nombre"),
    supabase.from("perfil_areas").select("perfil_id, area_id"),
    supabase.from("areas").select("id, nombre").order("nombre"),
  ]);
  if (perfilesRes.error) throw errorCorto("perfiles_error");
  if (paRes.error) throw errorCorto("perfil_areas_error");
  if (areasRes.error) throw errorCorto("areas_error");

  const areaIdsPorPerfil = new Map<string, number[]>();
  for (const pa of (paRes.data ?? []) as Fila[]) {
    const perfilId = typeof pa.perfil_id === "string" ? pa.perfil_id : null;
    const areaId = idNumero(pa.area_id);
    if (!perfilId || areaId == null) continue;
    const lista = areaIdsPorPerfil.get(perfilId) ?? [];
    lista.push(areaId);
    areaIdsPorPerfil.set(perfilId, lista);
  }

  const perfiles: PerfilReporte[] = [];
  for (const p of (perfilesRes.data ?? []) as Fila[]) {
    const id = typeof p.id === "string" ? p.id : "";
    if (!id) continue;
    const usuario = typeof p.usuario === "string" ? p.usuario : "";
    perfiles.push({
      id,
      nombre: (typeof p.nombre === "string" && p.nombre.trim()) || usuario,
      usuario,
      area_ids: (areaIdsPorPerfil.get(id) ?? []).sort((a, b) => a - b),
    });
  }

  const areas: { id: number; nombre: string }[] = [];
  for (const a of (areasRes.data ?? []) as Fila[]) {
    const id = idNumero(a.id);
    if (id == null) continue;
    areas.push({ id, nombre: typeof a.nombre === "string" ? a.nombre : "" });
  }

  return { perfiles, areas };
}

export type FilaReporte = FilaDiaria & {
  usuario: string;
  nombre: string;
  rol: string;
  activo: boolean;
};

export async function presenciaReporte(desde: string, hasta: string): Promise<FilaReporte[]> {
  if (!fechaValida(desde) || !fechaValida(hasta)) throw errorCorto("fecha_invalida");
  const d = desde.slice(0, 10);
  const h = hasta.slice(0, 10);
  if (d > h) throw errorCorto("fecha_invalida");

  const supabase = await createClient();
  // La RPC ya ordena por persona y fecha; sin paginar, el reporte se cortaba en 1000 filas.
  const crudas = await leerTodasLasFilas<Fila>(
    (primera, ultima) => supabase.rpc("presencia_reporte", { p_desde: d, p_hasta: h }).range(primera, ultima),
    "presencia_reporte_error",
  );

  const salida: FilaReporte[] = [];
  for (const f of crudas) {
    const perfilId = typeof f.perfil_id === "string" ? f.perfil_id : "";
    const fecha = fechaDia(f.fecha) ?? "";
    if (!perfilId || !fecha) continue;
    salida.push({
      perfil_id: perfilId,
      fecha,
      minutos_total: numero(f.minutos_total),
      minutos_activo: numero(f.minutos_activo),
      minutos_inactivo: numero(f.minutos_inactivo),
      minutos_esperados: numero(f.minutos_esperados),
      primera_vista: typeof f.primera_vista === "string" ? f.primera_vista : null,
      ultima_vista: typeof f.ultima_vista === "string" ? f.ultima_vista : null,
      estado: (typeof f.estado === "string" ? f.estado : "sin_horario") as EstadoDia,
      cumplimiento_pct: typeof f.cumplimiento_pct === "number" ? f.cumplimiento_pct : f.cumplimiento_pct == null ? null : numero(f.cumplimiento_pct, 0),
      usuario: typeof f.usuario === "string" ? f.usuario : "",
      nombre: typeof f.nombre === "string" && f.nombre.trim() ? f.nombre : typeof f.usuario === "string" ? f.usuario : "",
      rol: typeof f.rol === "string" ? f.rol : "",
      activo: f.activo === true,
    });
  }
  return salida;
}

// Horario efectivo por clave `${perfil_id}|${fecha}` para varios perfiles y
// fechas (una sola lectura; filtros y calendario). Los datos crudos se leen
// con la sesión de quien consulta; RLS vuelve a controlar. `resolverHorarioFecha`
// hace el cálculo; acá solo se carga.
export async function mapaHorarioEfectivo(perfilIds: string[], fechas: string[]): Promise<Record<string, HorarioDelDia | null>> {
  const ids = [...new Set((perfilIds ?? []).filter(Boolean))];
  const fechaLista = [...new Set((fechas ?? []).filter((f) => typeof f === "string" && esFechaISO(f)))];
  const salida: Record<string, HorarioDelDia | null> = {};
  if (ids.length === 0 || fechaLista.length === 0) return salida;

  const supabase = await createClient();
  const ctx = await cargarContextoHorario(supabase, ids);
  for (const perfilId of ids) {
    for (const fecha of fechaLista) {
      salida[`${perfilId}|${fecha}`] = resolverHorarioFecha(
        ctx.asignacionesPorPerfil.get(perfilId) ?? [],
        ctx.dias,
        ctx.excepcionesPorPerfil.get(perfilId) ?? [],
        ctx.feriados,
        fecha,
      );
    }
  }
  return salida;
}

// `ahora` por parámetro; zona America/Argentina/Buenos_Aires. Cualquier error
// (sin migración, sin permiso, base caída) → false: no se envían coordenadas;
// la sesión de presencia nunca se frena por esto.
export async function enHorarioAhora(perfilId: string, ahora: Date = new Date()): Promise<boolean> {
  try {
    const supabase = await createClient();
    const fecha = hoyEnZona(ahora);
    const ahoraMs = ahora.getTime();

    const asignacionesResult = await supabase
      .from("horario_asignaciones")
      .select("horario_id, valid_from, valid_to")
      .eq("perfil_id", perfilId);

    if (asignacionesResult.error) return false;

    const asignacionesCrudas = (asignacionesResult.data ?? []) as Fila[];
    const horarioIds = [
      ...new Set(asignacionesCrudas.map((a) => idNumero(a.horario_id)).filter((n): n is number => n != null)),
    ];
    const idsParaIn = horarioIds.length ? horarioIds : [-1];

    const [diasResult, horariosResult, excepcionResult, feriadoResult] = await Promise.all([
      supabase.from("horario_dias").select("horario_id, dia, entrada, salida").in("horario_id", idsParaIn),
      supabase
        .from("horarios")
        .select(
          "id, tolerancia_llegada_min, tolerancia_salida_min, almuerzo_desde, almuerzo_hasta, descontar_almuerzo",
        )
        .in("id", idsParaIn),
      supabase
        .from("horario_excepciones")
        .select("fecha, tipo, entrada, salida")
        .eq("perfil_id", perfilId)
        .eq("fecha", fecha)
        .maybeSingle(),
      supabase.from("feriados").select("fecha").eq("fecha", fecha).maybeSingle(),
    ]);

    if (diasResult.error || horariosResult.error || excepcionResult.error || feriadoResult.error) return false;

    const horarioPorId = new Map<number, Fila>();
    for (const h of (horariosResult.data ?? []) as Fila[]) {
      const id = idNumero(h.id);
      if (id != null) horarioPorId.set(id, h);
    }

    const asignaciones: HorarioAsignacion[] = [];
    for (const a of asignacionesCrudas) {
      const horarioId = idNumero(a.horario_id);
      const validFrom = fechaISO(a.valid_from);
      if (horarioId == null || !validFrom) continue;
      const validTo = fechaISO(a.valid_to);
      const horario = horarioPorId.get(horarioId);
      asignaciones.push({
        horario_id: horarioId,
        valid_from: validFrom,
        valid_to: validTo,
        // Campos aplanados y anidados: resolverHorarioFecha lee cualquiera.
        horario: horario
          ? {
              tolerancia_llegada_min: numero(horario.tolerancia_llegada_min),
              tolerancia_salida_min: numero(horario.tolerancia_salida_min),
              almuerzo_desde: typeof horario.almuerzo_desde === "string" ? horario.almuerzo_desde : null,
              almuerzo_hasta: typeof horario.almuerzo_hasta === "string" ? horario.almuerzo_hasta : null,
              descontar_almuerzo: horario.descontar_almuerzo === true,
            }
          : null,
        tolerancia_llegada_min: numero(horario?.tolerancia_llegada_min),
        tolerancia_salida_min: numero(horario?.tolerancia_salida_min),
        almuerzo_desde: typeof horario?.almuerzo_desde === "string" ? horario.almuerzo_desde : null,
        almuerzo_hasta: typeof horario?.almuerzo_hasta === "string" ? horario.almuerzo_hasta : null,
        descontar_almuerzo: horario?.descontar_almuerzo === true,
      });
    }

    const dias: HorarioDia[] = [];
    for (const d of (diasResult.data ?? []) as Fila[]) {
      const horarioId = idNumero(d.horario_id);
      const dia = numero(d.dia);
      if (horarioId == null || dia < 1 || dia > 7) continue;
      dias.push({
        horario_id: horarioId,
        dia,
        entrada: typeof d.entrada === "string" ? d.entrada : "",
        salida: typeof d.salida === "string" ? d.salida : "",
      });
    }

    const excepcionCruda = excepcionResult.data as Fila | null;
    const excepciones: Excepcion[] = [];
    if (excepcionCruda) {
      const tipo = excepcionCruda.tipo;
      if (tipo === "trabaja" || tipo === "libre" || tipo === "feriado") {
        excepciones.push({
          fecha,
          tipo,
          entrada: typeof excepcionCruda.entrada === "string" ? excepcionCruda.entrada : null,
          salida: typeof excepcionCruda.salida === "string" ? excepcionCruda.salida : null,
        });
      }
    }

    const feriados = feriadoResult.data ? [fecha] : [];

    const horarioHoy = resolverHorarioFecha(asignaciones, dias, excepciones, feriados, fecha);
    if (!horarioHoy || horarioHoy.tipo !== "trabaja") return false;
    return enVentanaDelDia(horarioHoy, fecha, ahoraMs);
  } catch {
    return false; // nunca bloquea nada por presencia
  }
}

// ---------------------------------------------------------------------
// ¿Presencia está activa para esta persona? Solo con un horario asignado
// (vigente o futuro). Lee sus propias asignaciones (RLS). Ante cualquier
// error queda APAGADA: nunca se registra a alguien sin estar seguros.
// `cache`: el layout, la página y las acciones lo piden en la misma petición.
// ---------------------------------------------------------------------
export const tienePresenciaActiva = cache(async (perfilId: string): Promise<boolean> => {
  if (!perfilId) return false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("horario_asignaciones")
      .select("valid_from, valid_to")
      .eq("perfil_id", perfilId)
      .limit(200);
    if (error) return false;
    const filas = ((data ?? []) as Fila[]).map((a) => ({ valid_from: fechaDia(a.valid_from) ?? "", valid_to: fechaDia(a.valid_to) }));
    return presenciaActiva(filas, hoyEnZona(new Date()));
  } catch {
    return false;
  }
});
