// Alertas en vivo de Presencia (spec docs/SPEC_PRESENCIA.md §6 P0 — Alertas).
// Función PURA: recibe la lista por persona con su horario efectivo de hoy y
// las sesiones relevantes; `ahora` se pasa. Sin push, sin email, sin cron:
// se recalcula al leer (polling de la lista). Sin PII.
//
// **A1 "No se conectó":** dispara a `entrada + max(15 min, tolerancia_llegada)`
//   (nunca suma ambos) si pasó y no hay sesión que solape la ventana del día.
//   Nunca dispara para `fuera_horario`, `sin_horario`, `libre`, `feriado` ni
//   sin horario. El `estado` recibido NO alcanza ni hace falta para decidir;
//   pero si el llamador marca `fuera_horario` / `sin_horario`, no hay A1.
// **A2 "Desconectado en horario":** hay sesión hoy, `ahora` dentro de la
//   ventana del día con tolerancias, y pasaron >30 min sin latido.
//
// Las ventanas son del día calendario en America/Argentina/Buenos_Aires.

import type { EstadoAviso } from "../inasistencias/tipos";
import type { PermisoHoy } from "../permisos-horas/presencia";
import type { EstadoVivo, HorarioDelDia, SesionCruda } from "./tipos";
import { hoyEnZona, minutosDesdeMedianoche, msDe, tiempoAMinutos, zonedDateTimeToUtc } from "./fechas";
import { finEfectivoSesionMs } from "./cortes";
import { TEXTOS_ALERTAS } from "./textos";

// ---------- Tipos ----------

export type FilaViva = {
  perfil_id: string;
  nombre: string;
  usuario?: string;
  area?: string | null;
  estado: EstadoVivo;
  horario: HorarioDelDia | null; // horario efectivo de hoy (resolverHorarioFecha)
  sesion: SesionCruda | null; // última sesión (presencia_lista / presencia_mi_estado)
  sesiones: SesionCruda[]; // sesiones relevantes de hoy (+ la última si hace falta)
  // Datos de render (lista-viva; no influyen en las alertas):
  tiempo_conectado_ms?: number;
  conexion_en?: string | null; // hora de conexión (started_at) de la sesión relevante
  // Aviso de inasistencia no cancelado que cubre hoy (solo si hoy trabaja). No
  // cambia `estado` (sigue siendo el de siempre): lo leen las alertas y la lista.
  aviso_hoy?: EstadoAviso | null;
  // Permiso por horas aprobado, en curso o ya terminado hoy (solo si hoy trabaja).
  permiso_hoy?: PermisoHoy | null;
};

export type TipoAlerta = "A1" | "A2";

export type Alerta = {
  perfil_id: string;
  perfil_nombre: string;
  tipo: TipoAlerta;
  codigo: "no_se_conecto" | "desconectado_en_horario";
  mensaje: string; // etiqueta legible, p. ej. 'A1 · No se conectó'
};

// ---------- Constantes ----------

export const UMBRAL_A1_MIN = 15; // minutos mínimos tras la entrada sin sesión
export const UMBRAL_A2_MIN = 30; // minutos sin latido con horario + sesión hoy
const MS_MINUTO = 60_000;

// ---------- Helpers ----------

type HorarioTrabaja = Extract<HorarioDelDia, { tipo: "trabaja" }>;

function numero(valor: number | undefined, defecto = 0): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : defecto;
}

function horarioTrabajaDe(horario: HorarioDelDia | null): HorarioTrabaja | null {
  return horario?.tipo === "trabaja" ? horario : null;
}

// Ventana del día [entrada, salida) en ms UTC para `fecha`.
function ventanaDelDia(fecha: string, horario: HorarioTrabaja): { inicioMs: number; finMs: number } | null {
  const inicioMs = zonedDateTimeToUtc(fecha, horario.entrada);
  const finMs = zonedDateTimeToUtc(fecha, horario.salida);
  if (!Number.isFinite(inicioMs) || !Number.isFinite(finMs)) return null;
  return { inicioMs, finMs };
}

// Ventana con tolerancias, en minutos desde la medianoche local.
function ventanaConTolerancias(horario: HorarioTrabaja): { inicioMin: number; finMin: number } {
  const entrada = tiempoAMinutos(horario.entrada);
  const salida = tiempoAMinutos(horario.salida);
  return {
    inicioMin: (Number.isFinite(entrada) ? entrada : 0) - numero(horario.tolerancia_llegada_min, 0),
    finMin: (Number.isFinite(salida) ? salida : 0) + numero(horario.tolerancia_salida_min, 0),
  };
}

function enVentanaConTolerancias(ahora: Date, horario: HorarioTrabaja): boolean {
  const { inicioMin, finMin } = ventanaConTolerancias(horario);
  const ahoraMin = minutosDesdeMedianoche(ahora);
  return inicioMin <= ahoraMin && ahoraMin <= finMin;
}

// ¿La sesión [started_at, ended_at ?? ahora) solapa la ventana del día
// (sin tolerancias)? La ventana es la del día calendario de `ahora`.
function sesionSolapaVentana(sesion: SesionCruda, ahora: Date, horario: HorarioTrabaja): boolean {
  if (!sesion) return false;
  const fecha = hoyEnZona(ahora);
  const ventana = ventanaDelDia(fecha, horario);
  if (!ventana) return false;

  const inicioSesionMs = msDe(sesion.started_at);
  // Una abierta sin latidos terminó en su último latido, no sigue hasta `ahora`.
  const finSesionMs = finEfectivoSesionMs(sesion, ahora.getTime());
  if (!Number.isFinite(inicioSesionMs) || !Number.isFinite(finSesionMs)) return false;

  const finEfectivo = Math.max(inicioSesionMs, finSesionMs);
  return inicioSesionMs < ventana.finMs && finEfectivo > ventana.inicioMs;
}

// Desde cuándo corren los plazos tras un permiso: si termina en el almuerzo
// descontado (desde su inicio), recién cuando termina el almuerzo.
function vueltaDelPermisoMs(fecha: string, horario: HorarioTrabaja, finMs: number): number {
  const a = horario.almuerzo?.descontar ? horario.almuerzo : null;
  if (!a) return finMs;
  const hastaMs = zonedDateTimeToUtc(fecha, a.hasta);
  return finMs >= zonedDateTimeToUtc(fecha, a.desde) && finMs < hastaMs ? hastaMs : finMs;
}

function sesionesDe(fila: FilaViva): SesionCruda[] {
  const lista = Array.isArray(fila?.sesiones) ? [...fila.sesiones] : [];
  if (fila?.sesion && !lista.includes(fila.sesion)) lista.push(fila.sesion);
  return lista.filter((s): s is SesionCruda => Boolean(s));
}

function sesionDeHoy(sesion: SesionCruda, hoy: string): boolean {
  const inicioMs = msDe(sesion?.started_at);
  if (!Number.isFinite(inicioMs)) return false;
  return hoyEnZona(new Date(inicioMs)) === hoy;
}

// Último latido recibido entre las sesiones (ms UTC); NaN si no hay.
function ultimoLatidoMs(sesiones: SesionCruda[]): number {
  let max = NaN;
  for (const s of sesiones) {
    const t = msDe(s?.last_heartbeat_at ?? "");
    if (Number.isFinite(t) && (!Number.isFinite(max) || t > max)) max = t;
  }
  return max;
}

// ---------- alertasDe ----------

export function alertasDe(lista: FilaViva[], ahora: Date): Alerta[] {
  const salida: Alerta[] = [];
  const ahoraMs = ahora?.getTime?.() ?? NaN;
  if (!Number.isFinite(ahoraMs)) return salida;

  const fecha = hoyEnZona(ahora);

  for (const fila of lista ?? []) {
    if (!fila) continue;
    const perfilId = typeof fila.perfil_id === "string" ? fila.perfil_id : "";
    if (!perfilId) continue;
    const perfilNombre = typeof fila.nombre === "string" && fila.nombre ? fila.nombre : fila.usuario ?? "";
    const horario = horarioTrabajaDe(fila.horario ?? null);
    if (!horario) continue; // sin horario / libre / feriado / sin asignación: nunca alertas
    // Quien avisó, está justificado o de vacaciones no dispara A1 ni A2; una
    // ausencia no justificada sí sigue (la persona no tiene permiso para faltar).
    if (fila.aviso_hoy === "aviso" || fila.aviso_hoy === "justificada" || fila.aviso_hoy === "vacaciones") continue;
    // Con permiso en curso, nada; terminado, los plazos corren desde su fin.
    // Un aviso de hoy manda sobre el permiso.
    const permiso = fila.aviso_hoy ? null : fila.permiso_hoy;
    if (permiso?.en_curso) continue;
    const finPermisoMs = permiso ? vueltaDelPermisoMs(fecha, horario, permiso.fin_ms) : 0;

    const sesiones = sesionesDe(fila);

    // ---------- A1 ----------
    const nuncaA1 = fila.estado === "fuera_horario" || fila.estado === "sin_horario";
    const ventana = ventanaDelDia(fecha, horario);
    if (ventana && !nuncaA1) {
      const toleranciaLlegada = numero(horario.tolerancia_llegada_min, 0);
      const umbralMin = Math.max(UMBRAL_A1_MIN, toleranciaLlegada);
      const disparoMs = Math.max(ventana.inicioMs, finPermisoMs) + umbralMin * MS_MINUTO;
      const solapa = sesiones.some((s) => sesionSolapaVentana(s, ahora, horario));
      if (ahoraMs >= disparoMs && !solapa) {
        salida.push({
          perfil_id: perfilId,
          perfil_nombre: perfilNombre,
          tipo: "A1",
          codigo: "no_se_conecto",
          mensaje: TEXTOS_ALERTAS.a1,
        });
      }
    }

    // ---------- A2 ----------
    if (enVentanaConTolerancias(ahora, horario)) {
      const haySesionHoy = sesiones.some((s) => sesionDeHoy(s, fecha));
      const ultimo = ultimoLatidoMs(sesiones);
      if (haySesionHoy && Number.isFinite(ultimo) && ahoraMs - Math.max(ultimo, finPermisoMs) > UMBRAL_A2_MIN * MS_MINUTO) {
        salida.push({
          perfil_id: perfilId,
          perfil_nombre: perfilNombre,
          tipo: "A2",
          codigo: "desconectado_en_horario",
          mensaje: TEXTOS_ALERTAS.a2,
        });
      }
    }
  }

  return salida;
}
