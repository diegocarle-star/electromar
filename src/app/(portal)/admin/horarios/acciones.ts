"use server";

// Horarios (/admin/horarios, Task 5). CRUD de horarios, días, tolerancias,
// almuerzo, asignación masiva (personas y/o área entera con fecha de
// efectividad), excepciones por persona y fecha, feriados globales.
//
// TODA acción arranca con exigirAdmin(). La base vuelve a controlar (RLS +
// security definer + permiso admin PRIMERO). Validación con funciones puras;
// códigos CORTOS; los textos visibles viven en src/lib/presencia/textos.ts
// (ERRORES_HORARIOS). Sin PII en logs; sin datos de afiliados.

import { refresh, revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { exigirAdmin } from "@/lib/auth";
import { esFechaISO, hoyEnZona, tiempoAMinutos } from "@/lib/presencia/fechas";
import { validarHorarioForm, type HorarioDiaForm } from "@/lib/presencia/horario-fecha";
import { recalcularDiarioDesdeSeguro } from "@/lib/presencia";

// ---------- Tipos ----------

export type ResultadoHorario = { ok?: boolean; error?: string; id?: number };

export type DatosGuardarHorario = {
  id?: number | string | null;
  nombre: string;
  toleranciaLlegadaMin?: number | string | null;
  toleranciaSalidaMin?: number | string | null;
  almuerzoDesde?: string | null;
  almuerzoHasta?: string | null;
  descontarAlmuerzo?: boolean;
};

export type DatosAsignarHorario = {
  perfiles?: string[]; // perfil_id (uuid); puede venir vacío si viene areaId
  areaId?: string; // area_id (bigint como string); puede venir vacío si vienen perfiles
  horarioId: number | string;
  desde: string; // fecha de efectividad "AAAA-MM-DD"
};

export type TipoExcepcionForm = "trabaja" | "libre" | "feriado";

export type DatosExcepcion = {
  perfilId: string;
  fecha: string;
  tipo: TipoExcepcionForm;
  entrada?: string | null; // "HH:MM"; obligatoria si tipo = trabaja
  salida?: string | null;
};

// ---------- Utilidades ----------

const CODIGOS_ERROR = [
  "nombre_invalido",
  "tolerancia_invalida",
  "almuerzo_invalido",
  "dia_invalido",
  "salida_no_mayor",
  "fecha_invalida",
  "entrada_salida_invalida",
  "tipo_invalido",
  "perfil_invalido",
  "horario_invalido",
  "horario_no_encontrado",
  "sin_perfiles",
  "area_invalida",
  "asignacion_no_encontrada",
  "horario_asignacion_solapada",
  "no_autorizado",
];

function errorDeBase(funcion: string, error: { message?: string | null; code?: string | null }): ResultadoHorario {
  const mensaje = typeof error.message === "string" ? error.message : "";
  const codigo = CODIGOS_ERROR.find((c) => mensaje.includes(c));
  if (!codigo) {
    // Nada de PII en logs: solo el código de la base, nunca el mensaje.
    console.error(`${funcion}:`, error.code ?? "sin_codigo");
    return { error: "error" };
  }
  return { error: codigo };
}

const error = (codigo: string): ResultadoHorario => ({ error: codigo });

const esUuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

function idPositivo(valor: unknown): number | null {
  if (valor == null || valor === "") return null;
  const n = typeof valor === "number" ? valor : typeof valor === "string" && valor.trim() ? Number(valor.trim()) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

function numeroParaValidar(valor: unknown, defecto = 0): number {
  if (valor == null || valor === "") return defecto;
  if (typeof valor === "number") return valor;
  if (typeof valor === "string" && valor.trim()) return Number(valor.trim());
  return NaN;
}

function horaONull(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor !== "string") return ""; // invalida; la validación lo rechaza
  return valor.trim() || null;
}

function minutosHora(valor: unknown): number | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  const m = tiempoAMinutos(valor.trim());
  return Number.isFinite(m) ? m : null;
}

function textoONull(valor: unknown): string | null {
  if (valor == null) return null;
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio : null;
}

// ---------- Recálculo de presencia_diaria tras ediciones (spec §P0) ----------
// Best-effort dentro de `recalcularDiarioDesdeSeguro`; el cambio ya se guardó.

type SupabaseAcciones = Awaited<ReturnType<typeof createClient>>;

function codigoRecalculo(error: unknown): string {
  if (typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code || "sin_codigo";
  }
  return "sin_codigo";
}

async function recalcularTodosDesde(supabase: SupabaseAcciones, desde: string): Promise<void> {
  try {
    const { data, error } = await supabase.from("perfiles").select("id").eq("activo", true);
    if (error || !data) return;
    const perfiles = [...new Set(data.map((p) => (typeof p.id === "string" ? p.id : "")).filter(Boolean))];
    await recalcularDiarioDesdeSeguro(perfiles, desde);
  } catch (error) {
    console.error("recalcularTodosDesde:", codigoRecalculo(error));
  }
}

async function recalcularHorarioDesde(supabase: SupabaseAcciones, horarioId: number): Promise<void> {
  try {
    const { data, error } = await supabase
      .from("horario_asignaciones")
      .select("perfil_id, valid_from")
      .eq("horario_id", horarioId);
    if (error || !data || data.length === 0) return;

    const perfiles = [...new Set(data.map((a) => (typeof a.perfil_id === "string" ? a.perfil_id : "")).filter(Boolean))];
    if (perfiles.length === 0) return;

    let desde = hoyEnZona(new Date());
    for (const a of data) {
      const validFrom = typeof a.valid_from === "string" ? a.valid_from.slice(0, 10) : "";
      if (validFrom && esFechaISO(validFrom) && validFrom < desde) desde = validFrom;
    }
    await recalcularDiarioDesdeSeguro(perfiles, desde);
  } catch (error) {
    console.error("recalcularHorarioDesde:", codigoRecalculo(error));
  }
}

// ---------- Horario: alta / edición ----------

export async function guardarHorario(datos: DatosGuardarHorario): Promise<ResultadoHorario> {
  await exigirAdmin();

  const entrada = datos ?? ({} as DatosGuardarHorario);
  const nombre = typeof entrada.nombre === "string" ? entrada.nombre : "";
  const toleranciaLlegadaMin = numeroParaValidar(entrada.toleranciaLlegadaMin, 0);
  const toleranciaSalidaMin = numeroParaValidar(entrada.toleranciaSalidaMin, 0);
  const almuerzoDesde = horaONull(entrada.almuerzoDesde);
  const almuerzoHasta = horaONull(entrada.almuerzoHasta);
  const descontarAlmuerzo = entrada.descontarAlmuerzo === true;

  // Validación pura compartida. `almuerzoDesde`/`almuerzoHasta` invalidos
  // (no vacíos y no hora) quedan como string para que la validación los rechace.
  const problema = validarHorarioForm({
    nombre,
    toleranciaLlegadaMin,
    toleranciaSalidaMin,
    almuerzoDesde: entrada.almuerzoDesde == null ? null : String(entrada.almuerzoDesde).trim() || null,
    almuerzoHasta: entrada.almuerzoHasta == null ? null : String(entrada.almuerzoHasta).trim() || null,
    descontarAlmuerzo,
  });
  if (problema) return error(problema);

  let id: number | null = null;
  if (entrada.id != null && entrada.id !== "") {
    id = idPositivo(entrada.id);
    if (id == null) return error("horario_invalido");
  }

  const supabase = await createClient();
  const { data, error: errorBase } = await supabase.rpc("horario_guardar", {
    p_id: id,
    p_nombre: nombre.trim(),
    p_tolerancia_llegada_min: toleranciaLlegadaMin,
    p_tolerancia_salida_min: toleranciaSalidaMin,
    p_almuerzo_desde: almuerzoDesde,
    p_almuerzo_hasta: almuerzoHasta,
    p_descontar_almuerzo: descontarAlmuerzo,
  });
  if (errorBase) return errorDeBase("guardarHorario", errorBase);

  const fila = (data ?? null) as { id?: number | string } | null;
  const idCreado = idPositivo(fila?.id ?? id);
  if (idCreado != null) await recalcularHorarioDesde(supabase, idCreado);
  revalidatePath("/admin/usuarios");
  refresh();
  return { ok: true, id: idCreado ?? undefined };
}

// ---------- Días del horario ----------

export async function guardarDias(datos: { horarioId: number | string; dias: HorarioDiaForm[] }): Promise<ResultadoHorario> {
  await exigirAdmin();

  const entrada = datos ?? ({ horarioId: "", dias: [] } as { horarioId: number | string; dias: HorarioDiaForm[] });
  const horarioId = idPositivo(entrada.horarioId);
  if (horarioId == null) return error("horario_invalido");

  const diasCrudos = Array.isArray(entrada.dias) ? entrada.dias : [];
  const problema = validarHorarioForm({ nombre: "Horario", dias: diasCrudos });
  if (problema) return error(problema);

  const dias = diasCrudos.map((d) => ({ dia: d.dia, entrada: d.entrada.trim(), salida: d.salida.trim() }));

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("horario_dias_guardar", {
    p_horario_id: horarioId,
    p_dias: dias,
  });
  if (errorBase) return errorDeBase("guardarDias", errorBase);

  await recalcularHorarioDesde(supabase, horarioId);
  revalidatePath("/admin/usuarios");
  refresh();
  return { ok: true };
}

// ---------- Archivar ----------

export async function archivarHorario(horarioId: number | string): Promise<ResultadoHorario> {
  await exigirAdmin();

  const id = idPositivo(horarioId);
  if (id == null) return error("horario_invalido");

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("horario_archivar", { p_horario_id: id });
  if (errorBase) return errorDeBase("archivarHorario", errorBase);

  revalidatePath("/admin/usuarios");
  refresh();
  return { ok: true };
}

// ---------- Asignación masiva ----------

export async function asignarHorario(datos: DatosAsignarHorario): Promise<ResultadoHorario> {
  await exigirAdmin();

  const entrada = datos ?? ({} as DatosAsignarHorario);

  // Personas individuales (uuid); sin vacíos; sin repetidos.
  const perfiles: string[] = [];
  const perfilesCrudos = Array.isArray(entrada.perfiles) ? entrada.perfiles : [];
  for (const p of perfilesCrudos) {
    if (p == null) continue;
    if (typeof p !== "string" || p.trim() === "") continue;
    if (!esUuid(p.trim())) return error("perfil_invalido");
    if (!perfiles.includes(p.trim())) perfiles.push(p.trim());
  }

  // Área entera (bigint como string); opcional.
  let areaIdNum: number | null = null;
  if (entrada.areaId != null && entrada.areaId !== "") {
    areaIdNum = idPositivo(entrada.areaId);
    if (areaIdNum == null) return error("area_invalida");
  }

  if (perfiles.length === 0 && areaIdNum == null) return error("sin_perfiles");

  const horarioId = idPositivo(entrada.horarioId);
  if (horarioId == null) return error("horario_invalido");

  // Fecha de efectividad: obligatoria, válida. Reutiliza la validación pura.
  const desde = typeof entrada.desde === "string" ? entrada.desde.trim() : "";
  if (desde === "") return error("fecha_invalida");
  const problema = validarHorarioForm({ nombre: "Horario", desde });
  if (problema) return error(problema); // fecha_invalida
  if (!esFechaISO(desde)) return error("fecha_invalida");

  const supabase = await createClient();
  const { data: asignadas, error: errorBase } = await supabase.rpc("horario_asignar", {
    p_perfiles: perfiles.length ? perfiles : null,
    p_area_id: areaIdNum,
    p_horario_id: horarioId,
    p_desde: desde,
  });
  if (errorBase) return errorDeBase("asignarHorario", errorBase);

  // `horario_asignar` devuelve las asignaciones creadas (perfil + validez).
  const perfilesAsignados: string[] = [];
  if (Array.isArray(asignadas)) {
    for (const a of asignadas) {
      const perfilId = typeof (a as { perfil_id?: unknown }).perfil_id === "string" ? (a as { perfil_id: string }).perfil_id : "";
      if (perfilId && !perfilesAsignados.includes(perfilId)) perfilesAsignados.push(perfilId);
    }
  }
  await recalcularDiarioDesdeSeguro(perfilesAsignados, desde);

  revalidatePath("/admin/usuarios");
  refresh();
  return { ok: true };
}

// ---------- Anular asignación ----------

export async function anularAsignacion(datos: { perfilId: string; validFrom: string }): Promise<ResultadoHorario> {
  await exigirAdmin();

  const perfilId = typeof datos?.perfilId === "string" ? datos.perfilId.trim() : "";
  if (!esUuid(perfilId)) return error("perfil_invalido");

  const validFrom = typeof datos?.validFrom === "string" ? datos.validFrom.trim() : "";
  if (validFrom === "" || !esFechaISO(validFrom)) return error("fecha_invalida");

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("horario_asignacion_anular", {
    p_perfil_id: perfilId,
    p_valid_from: validFrom,
  });
  if (errorBase) return errorDeBase("anularAsignacion", errorBase);

  await recalcularDiarioDesdeSeguro([perfilId], validFrom);
  revalidatePath("/admin/usuarios");
  refresh();
  return { ok: true };
}

// ---------- Excepciones por persona y fecha ----------

export async function guardarExcepcion(datos: DatosExcepcion): Promise<ResultadoHorario> {
  await exigirAdmin();

  const entrada = datos ?? ({} as DatosExcepcion);
  const perfilId = typeof entrada.perfilId === "string" ? entrada.perfilId.trim() : "";
  if (!esUuid(perfilId)) return error("perfil_invalido");

  const fecha = typeof entrada.fecha === "string" ? entrada.fecha.trim() : "";
  if (fecha === "" || !esFechaISO(fecha)) return error("fecha_invalida");

  const tipo = entrada.tipo;
  if (tipo !== "trabaja" && tipo !== "libre" && tipo !== "feriado") return error("tipo_invalido");

  let horaEntrada: string | null = null;
  let horaSalida: string | null = null;
  if (tipo === "trabaja") {
    horaEntrada = horaONull(entrada.entrada);
    horaSalida = horaONull(entrada.salida);
    if (horaEntrada === "" || horaSalida === "") return error("entrada_salida_invalida"); // inválida (no vacía pero mal formada)
    if (horaEntrada == null || horaSalida == null) return error("entrada_salida_invalida");
    const e = minutosHora(horaEntrada);
    const s = minutosHora(horaSalida);
    if (e === null || s === null) return error("entrada_salida_invalida");
    if (s <= e) return error("salida_no_mayor");
  }

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("horario_excepcion_guardar", {
    p_perfil_id: perfilId,
    p_fecha: fecha,
    p_tipo: tipo,
    p_entrada: tipo === "trabaja" ? horaEntrada : null,
    p_salida: tipo === "trabaja" ? horaSalida : null,
  });
  if (errorBase) return errorDeBase("guardarExcepcion", errorBase);

  await recalcularDiarioDesdeSeguro([perfilId], fecha);
  refresh();
  return { ok: true };
}

export async function borrarExcepcion(datos: { perfilId: string; fecha: string }): Promise<ResultadoHorario> {
  await exigirAdmin();

  const perfilId = typeof datos?.perfilId === "string" ? datos.perfilId.trim() : "";
  if (!esUuid(perfilId)) return error("perfil_invalido");

  const fecha = typeof datos?.fecha === "string" ? datos.fecha.trim() : "";
  if (fecha === "" || !esFechaISO(fecha)) return error("fecha_invalida");

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("horario_excepcion_borrar", {
    p_perfil_id: perfilId,
    p_fecha: fecha,
  });
  if (errorBase) return errorDeBase("borrarExcepcion", errorBase);

  await recalcularDiarioDesdeSeguro([perfilId], fecha);
  refresh();
  return { ok: true };
}

// ---------- Feriados globales ----------

export async function guardarFeriado(datos: { fecha: string; motivo?: string | null }): Promise<ResultadoHorario> {
  await exigirAdmin();

  const fecha = typeof datos?.fecha === "string" ? datos.fecha.trim() : "";
  if (fecha === "" || !esFechaISO(fecha)) return error("fecha_invalida");
  const motivo = textoONull(datos?.motivo);

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("feriado_guardar", {
    p_fecha: fecha,
    p_motivo: motivo,
  });
  if (errorBase) return errorDeBase("guardarFeriado", errorBase);

  await recalcularTodosDesde(supabase, fecha);
  refresh();
  return { ok: true };
}

export async function borrarFeriado(datos: { fecha: string }): Promise<ResultadoHorario> {
  await exigirAdmin();

  const fecha = typeof datos?.fecha === "string" ? datos.fecha.trim() : "";
  if (fecha === "" || !esFechaISO(fecha)) return error("fecha_invalida");

  const supabase = await createClient();
  const { error: errorBase } = await supabase.rpc("feriado_borrar", { p_fecha: fecha });
  if (errorBase) return errorDeBase("borrarFeriado", errorBase);

  await recalcularTodosDesde(supabase, fecha);
  refresh();
  return { ok: true };
}
