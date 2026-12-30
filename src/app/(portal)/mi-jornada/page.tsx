import type { Metadata } from "next";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { calcularDiasPropiosEnMemoria, mapaHorarioEfectivo, tienePresenciaActiva } from "@/lib/presencia";
import { redirect } from "next/navigation";
import { cargarContextoPermisos } from "@/lib/permisos-horas";
import { aplicarPermisosYAvisos } from "@/lib/permisos-horas/presencia";
import { getDiasCubiertos } from "@/lib/vacaciones";
import { TabsJornada } from "@/components/mi-jornada/tabs-jornada";
import { estadoVivo } from "@/lib/presencia/estados";
import type { FilaDiaria } from "@/lib/presencia/materializar";
import { hoyEnZona, horaMinuto, sumarDiasISO } from "@/lib/presencia/fechas";
import type { EstadoDia, SesionCruda } from "@/lib/presencia/tipos";
import { TEXTOS_MI_JORNADA } from "@/lib/presencia/textos";
import { resumirPeriodo } from "@/lib/presencia/resumen-periodo";
import {
  ResumenJornada,
  type AsignacionJornada,
  type ExcepcionJornada,
  type HorarioVigenteJornada,
  type TipoExcepcionJornada,
} from "@/components/presencia/resumen-jornada";

export const metadata: Metadata = { title: TEXTOS_MI_JORNADA.titulo };

// /mi-jornada (empleado): estado actual, horario vigente con historial y
// excepciones, su día de hoy y su histórico 30/90 días con sus propios
// indicadores de tardanza / incompleto. SOLO datos propios (RLS +
// presencia_mi_estado + presencia_diaria propias; horario propio). Toda
// página nueva arranca con exigirUsuarioHabilitado(). No guarda NADA: hoy y los
// días cerrados faltantes o no definitivos se calculan en memoria con las
// sesiones propias y se muestran junto al histórico guardado (también para un
// admin en su propia pantalla). Sin datos de afiliados; sin PII en logs.

type FilaCruda = Record<string, unknown>;

function errorCorto(codigo: string): Error {
  return Object.assign(new Error(codigo), { code: codigo });
}

function codigoError(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const e = error as { code?: unknown };
    if (typeof e.code === "string" && e.code) return e.code;
    if (typeof e.code === "number") return String(e.code);
  }
  return "sin_codigo";
}

function numero(valor: unknown, defecto = 0): number {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(n) ? n : defecto;
}

function idNumero(valor: unknown): number | null {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

function fechaDia(valor: unknown): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor !== "string") return "";
  return valor.slice(0, 10);
}

function tiempoONull(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  return horaMinuto(valor);
}

function fuenteSesion(valor: unknown): "gps" | "ip" | "ninguna" {
  return valor === "gps" || valor === "ip" ? valor : "ninguna";
}

function sesionMiEstado(f: FilaCruda | null): SesionCruda | null {
  if (!f) return null;
  if (f.sesion_id == null && f.started_at == null) return null;
  return {
    id: idNumero(f.sesion_id) ?? undefined,
    perfil_id: typeof f.perfil_id === "string" ? f.perfil_id : undefined,
    started_at: typeof f.started_at === "string" ? f.started_at : new Date(0).toISOString(),
    ended_at: typeof f.ended_at === "string" ? f.ended_at : null,
    last_heartbeat_at: typeof f.last_heartbeat_at === "string" ? f.last_heartbeat_at : null,
    last_visible_at: typeof f.last_visible_at === "string" ? f.last_visible_at : null,
    active_seconds: numero(f.active_seconds),
    inactive_seconds: numero(f.inactive_seconds),
    fuente: fuenteSesion(f.fuente),
  };
}

// ---------- Horario propio ----------

function vigenteEnFecha(valid_from: string, valid_to: string | null, fecha: string): boolean {
  if (!valid_from || valid_from > fecha) return false;
  if (valid_to == null) return true;
  return fecha < valid_to; // valid_to EXCLUSIVO
}

async function miHorario(perfilId: string, hoy: string): Promise<{
  asignaciones: AsignacionJornada[];
  horarioVigente: HorarioVigenteJornada | null;
  asignacionVigente: AsignacionJornada | null;
}> {
  const supabase = await createClient();

  const asignacionesRes = await supabase
    .from("horario_asignaciones")
    .select("horario_id, valid_from, valid_to")
    .eq("perfil_id", perfilId)
    .order("valid_from", { ascending: false });
  if (asignacionesRes.error) throw errorCorto("horario_asignaciones_error");
  const asignacionesCrudas = (asignacionesRes.data ?? []) as FilaCruda[];

  const horarioIds = [...new Set(asignacionesCrudas.map((a) => idNumero(a.horario_id)).filter((n): n is number => n != null))];

  const horarioPorId = new Map<number, FilaCruda>();
  if (horarioIds.length > 0) {
    const horariosRes = await supabase
      .from("horarios")
      .select("id, nombre, tolerancia_llegada_min, tolerancia_salida_min, almuerzo_desde, almuerzo_hasta, descontar_almuerzo")
      .in("id", horarioIds);
    if (horariosRes.error) throw errorCorto("horarios_error");
    for (const h of (horariosRes.data ?? []) as FilaCruda[]) {
      const id = idNumero(h.id);
      if (id != null) horarioPorId.set(id, h);
    }
  }

  const asignaciones: AsignacionJornada[] = [];
  for (const a of asignacionesCrudas) {
    const horarioId = idNumero(a.horario_id);
    const validFrom = fechaDia(a.valid_from);
    if (horarioId == null || !validFrom) continue;
    const validTo = a.valid_to == null ? null : fechaDia(a.valid_to);
    const h = horarioPorId.get(horarioId);
    const horarioNombre = (typeof h?.nombre === "string" && h.nombre.trim()) || `Horario ${horarioId}`;
    asignaciones.push({
      horario_id: horarioId,
      horario_nombre: horarioNombre,
      valid_from: validFrom,
      valid_to_inclusivo: validTo ? sumarDiasISO(validTo, -1) : null, // la base guarda exclusivo; se muestra inclusivo
      vigente: vigenteEnFecha(validFrom, validTo, hoy),
    });
  }
  asignaciones.sort((a, b) => b.valid_from.localeCompare(a.valid_from));

  // Asignación vigente hoy (no basta con `vigente` del orden; se re-chequea).
  const asignacionVigenteCruda =
    asignacionesCrudas.find((a) => {
      const validFrom = fechaDia(a.valid_from);
      const validTo = a.valid_to == null ? null : fechaDia(a.valid_to);
      return vigenteEnFecha(validFrom, validTo, hoy);
    }) ?? null;

  let horarioVigente: HorarioVigenteJornada | null = null;
  const horarioIdVigente = asignacionVigenteCruda ? idNumero(asignacionVigenteCruda.horario_id) : null;
  if (horarioIdVigente != null) {
    const h = horarioPorId.get(horarioIdVigente);
    const diasRes = await supabase.from("horario_dias").select("dia, entrada, salida").eq("horario_id", horarioIdVigente).order("dia");
    if (diasRes.error) throw errorCorto("horario_dias_error");
    const dias = ((diasRes.data ?? []) as FilaCruda[])
      .map((d) => ({
        dia: numero(d.dia),
        entrada: typeof d.entrada === "string" ? horaMinuto(d.entrada) : "",
        salida: typeof d.salida === "string" ? horaMinuto(d.salida) : "",
      }))
      .filter((d) => d.dia >= 1 && d.dia <= 7)
      .sort((a, b) => a.dia - b.dia);

    horarioVigente = {
      horario_id: horarioIdVigente,
      nombre: (typeof h?.nombre === "string" && h.nombre.trim()) || `Horario ${horarioIdVigente}`,
      tolerancia_llegada_min: numero(h?.tolerancia_llegada_min),
      tolerancia_salida_min: numero(h?.tolerancia_salida_min),
      almuerzo_desde: tiempoONull(h?.almuerzo_desde),
      almuerzo_hasta: tiempoONull(h?.almuerzo_hasta),
      descontar_almuerzo: h?.descontar_almuerzo === true,
      dias,
    };
  }

  const asignacionVigente = asignaciones.find((a) => a.vigente) ?? null;
  return { asignaciones, horarioVigente, asignacionVigente };
}

async function misExcepciones(perfilId: string): Promise<ExcepcionJornada[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("horario_excepciones")
    .select("fecha, tipo, entrada, salida")
    .eq("perfil_id", perfilId)
    .order("fecha", { ascending: false });
  if (error) throw errorCorto("horario_excepciones_error");

  const salida: ExcepcionJornada[] = [];
  for (const e of (data ?? []) as FilaCruda[]) {
    const fecha = fechaDia(e.fecha);
    const tipo = e.tipo;
    if (!fecha) continue;
    if (tipo !== "trabaja" && tipo !== "libre" && tipo !== "feriado") continue;
    salida.push({
      fecha,
      tipo: tipo as TipoExcepcionJornada,
      entrada: tipo === "trabaja" ? tiempoONull(e.entrada) : null,
      salida: tipo === "trabaja" ? tiempoONull(e.salida) : null,
    });
  }
  return salida;
}

// ---------- presencia_diaria propia ----------

const ESTADOS_DIA: ReadonlySet<string> = new Set([
  "feriado",
  "libre",
  "sin_horario",
  "ausente",
  "llegada_tarde",
  "salida_anticipada",
  "incompleto",
  "a_tiempo",
  "en_curso",
]);

function filaDiaria(f: FilaCruda, perfilId: string): FilaDiaria {
  const estadoCrudo = typeof f.estado === "string" ? f.estado : "sin_horario";
  return {
    perfil_id: perfilId,
    fecha: fechaDia(f.fecha),
    minutos_total: numero(f.minutos_total),
    minutos_activo: numero(f.minutos_activo),
    minutos_inactivo: numero(f.minutos_inactivo),
    minutos_esperados: numero(f.minutos_esperados),
    primera_vista: typeof f.primera_vista === "string" ? f.primera_vista : null,
    ultima_vista: typeof f.ultima_vista === "string" ? f.ultima_vista : null,
    estado: (ESTADOS_DIA.has(estadoCrudo) ? estadoCrudo : "sin_horario") as EstadoDia,
    cumplimiento_pct:
      typeof f.cumplimiento_pct === "number"
        ? Math.max(0, Math.min(100, Math.round(f.cumplimiento_pct)))
        : f.cumplimiento_pct == null
          ? null
          : Math.max(0, Math.min(100, Math.round(numero(f.cumplimiento_pct)))),
  };
}

async function diariaPropia(perfilId: string, desde: string, hoy: string): Promise<FilaDiaria[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("presencia_diaria")
    .select("fecha, minutos_total, minutos_activo, minutos_inactivo, minutos_esperados, primera_vista, ultima_vista, estado, cumplimiento_pct")
    .eq("perfil_id", perfilId)
    .gte("fecha", desde)
    .lte("fecha", hoy)
    .order("fecha", { ascending: true });
  if (error) throw errorCorto("presencia_diaria_error");
  return ((data ?? []) as FilaCruda[]).map((f) => filaDiaria(f, perfilId)).filter((f) => f.fecha !== "");
}

// ---------- Página ----------

export default async function MiJornadaPage() {
  const usuario = await exigirUsuarioHabilitado();
  // Sin horario asignado, Presencia está apagada para esta persona: va directo a Horas extra.
  if (!(await tienePresenciaActiva(usuario.id))) redirect("/mi-jornada/horas-extra");
  const perfilId = usuario.id;

  const ahora = new Date();
  const hoy = hoyEnZona(ahora);
  const desde30 = sumarDiasISO(hoy, -29); // 30 días incluyendo hoy
  const desde90 = sumarDiasISO(hoy, -89); // 90 días incluyendo hoy

  const supabase = await createClient();

  const estadoRes = await supabase.rpc("presencia_mi_estado");
  if (estadoRes.error) throw errorCorto("presencia_mi_estado_error");
  const miEstadoCrudo = ((estadoRes.data ?? []) as FilaCruda[])[0] ?? null;
  const sesion = sesionMiEstado(miEstadoCrudo);

  const horariosMap = await mapaHorarioEfectivo([perfilId], [hoy]);
  const horarioHoy = horariosMap[`${perfilId}|${hoy}`] ?? null;
  const estado = estadoVivo({ sesion, ahora, horarioHoy });

  // Sus avisos y vacaciones (la base solo le devuelve lo suyo). Si falla, [] y todo se ve como antes.
  const [horario, excepciones, filasGuardadas, filasEnMemoria, avisos, permisos] = await Promise.all([
    miHorario(perfilId, hoy),
    misExcepciones(perfilId),
    diariaPropia(perfilId, desde90, hoy),
    calcularDiasPropiosEnMemoria(perfilId, ahora).catch((error: unknown) => {
      // Sin el cálculo en memoria se muestra lo guardado; nunca rompe la pantalla.
      console.error("calcularDiasPropiosEnMemoria:", codigoError(error));
      return [] as FilaDiaria[];
    }),
    getDiasCubiertos(desde90, hoy),
    cargarContextoPermisos(desde90, hoy, perfilId),
  ]);

  // Lo calculado en memoria pisa a lo guardado (fotos parciales o días que faltan).
  const porFecha = new Map<string, FilaDiaria>();
  for (const fila of filasGuardadas) porFecha.set(fila.fecha, fila);
  for (const fila of filasEnMemoria) if (fila.fecha >= desde90) porFecha.set(fila.fecha, fila);
  // Permisos y después el aviso: se aplican al leer y antes de resumir (lo guardado sigue crudo).
  const filas90 = aplicarPermisosYAvisos([...porFecha.values()], permisos, avisos, ahora).sort((a, b) => a.fecha.localeCompare(b.fecha));

  const filas30 = filas90.filter((f) => f.fecha >= desde30);
  const diaHoy = filas90.find((f) => f.fecha === hoy) ?? null;
  const historico30 = resumirPeriodo(filas30);
  const historico90 = resumirPeriodo(filas90);
  const filasRecientes = [...filas30].sort((a, b) => a.fecha.localeCompare(b.fecha));

  const nombre =
    (typeof miEstadoCrudo?.nombre === "string" && miEstadoCrudo.nombre.trim()) ||
    (typeof miEstadoCrudo?.usuario === "string" && miEstadoCrudo.usuario) ||
    usuario.nombre ||
    usuario.usuario;

  return (
    <>
      <TabsJornada activa="presencia" conPresencia />
      <ResumenJornada
      nombre={nombre}
      estadoVivo={estado}
      conSesion={sesion != null}
      horarioHoy={horarioHoy}
      horarioVigente={horario.horarioVigente}
      asignacionVigente={horario.asignacionVigente}
      asignaciones={horario.asignaciones}
      excepciones={excepciones}
      diaHoy={diaHoy}
      filasRecientes={filasRecientes}
      historico30={historico30}
      historico90={historico90}
      hoy={hoy}
      />
    </>
  );
}
