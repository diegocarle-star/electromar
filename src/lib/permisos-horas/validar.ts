// Validaciones de Permisos por horas (la base vuelve a controlar todo lo que no
// depende del horario). Sin "server-only". Errores: el texto visible.
import { diasEntre, esFechaIso } from "../inasistencias/dias";
import { MOTIVOS, type Motivo } from "../inasistencias/tipos";
import { LIMITES_INASISTENCIAS as L, limpiarTexto, validarMotivo } from "../inasistencias/validar";
import { tiempoAMinutos, zonedDateTimeToUtc } from "../presencia/fechas";
import type { HorarioDelDia } from "../presencia/tipos";
import { minutosDePermiso } from "./presencia";
import { ERRORES_PERMISOS as E, TEXTOS_HORARIO_PERMISO, TEXTOS_HORARIO_PERMISO_OTRO } from "./textos";
import type { EstadoPermiso } from "./tipos";

export const MINUTOS_MINIMOS_PERMISO = 15;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

export type DatosPermiso = { fecha: string; desde: string; hasta: string; motivo: Motivo; comentario: string | null };

// Dos dígitos para la hora y los minutos; los segundos, solo en cero (la base
// guarda minutos enteros y los devuelve como "10:00:00").
const HORA = /^([01]\d|2[0-3]):([0-5]\d)(?::00(?:\.0+)?)?$/;

export function normalizarHora(valor: unknown): string | null {
  const m = typeof valor === "string" ? HORA.exec(valor) : null;
  return m ? `${m[1]}:${m[2]}` : null;
}

const esMotivo = (m: unknown): m is Motivo => typeof m === "string" && (MOTIVOS as readonly string[]).includes(m);

function errorDeHorario(desde: string, hasta: string, horario: HorarioDelDia, paraOtro: boolean): string | null {
  const H = paraOtro ? TEXTOS_HORARIO_PERMISO_OTRO : TEXTOS_HORARIO_PERMISO;
  if (horario.tipo !== "trabaja") return H.noTrabaja;
  const [inicio, fin] = [tiempoAMinutos(desde), tiempoAMinutos(hasta)];
  const [entrada, salida] = [tiempoAMinutos(horario.entrada), tiempoAMinutos(horario.salida)];
  if (inicio < entrada || fin > salida) return H.fueraDeJornada(horario.entrada, horario.salida);
  // En minutos exigibles: el almuerzo descontado no cuenta.
  const pedidos = minutosDePermiso(horario, [{ desde, hasta }]);
  if (pedidos === 0) return H.almuerzo;
  return pedidos >= minutosDePermiso(horario, [{ desde: horario.entrada, hasta: horario.salida }]) ? H.todaLaJornada : null;
}

// `hoy` es la fecha de Argentina (AAAA-MM-DD). `horario` es el efectivo del día
// pedido; sin horario (null o ausente) no se controla la jornada. `paraOtro`:
// un admin carga por otra persona, así que los textos no le hablan a él.
export function validarPermiso(
  entrada: { fecha: unknown; desde: unknown; hasta: unknown; motivo: unknown; comentario?: unknown },
  hoy: string,
  horario?: HorarioDelDia | null,
  paraOtro = false,
): Resultado<DatosPermiso> {
  const { fecha, motivo } = entrada;
  if (!esFechaIso(fecha) || diasEntre(fecha, hoy) > L.diasAtras || diasEntre(hoy, fecha) > L.diasAdelante) {
    return { ok: false, error: E.fecha_invalida };
  }
  const desde = normalizarHora(entrada.desde);
  const hasta = normalizarHora(entrada.hasta);
  if (!desde || !hasta || tiempoAMinutos(hasta) - tiempoAMinutos(desde) < MINUTOS_MINIMOS_PERMISO) {
    return { ok: false, error: E.horas_invalidas };
  }
  if (!esMotivo(motivo)) return { ok: false, error: E.motivo_invalido };

  const comentario = limpiarTexto(entrada.comentario);
  if ([...comentario].length > L.comentarioMax) return { ok: false, error: E.comentario_largo };
  if (motivo === "otro" && [...comentario].length < L.comentarioOtroMin) return { ok: false, error: E.comentario_obligatorio };

  const problema = horario ? errorDeHorario(desde, hasta, horario, paraOtro) : null;
  if (problema) return { ok: false, error: problema };
  return { ok: true, datos: { fecha, desde, hasta, motivo, comentario: comentario === "" ? null : comentario } };
}

export type DatosResolucionPermiso = { estado: "aprobado" | "rechazado"; motivo: string | null };

// Rechazar y cambiar una decisión ya tomada (esCambio) exigen motivo.
export function validarResolucionPermiso(entrada: {
  estado: unknown;
  motivo: unknown;
  esCambio?: boolean;
}): Resultado<DatosResolucionPermiso> {
  const { estado } = entrada;
  if (estado !== "aprobado" && estado !== "rechazado") return { ok: false, error: E.estado_invalido };
  const motivo = validarMotivo(entrada.motivo, estado === "rechazado" || entrada.esCambio === true);
  return motivo.ok ? { ok: true, datos: { estado, motivo: motivo.datos } } : motivo;
}

// P10: el dueño cancela lo pendiente, o lo aprobado que todavía no empezó.
export function puedeCancelarElDueno(permiso: { estado: EstadoPermiso; fecha: string; desde: string }, ahora: Date): boolean {
  if (permiso.estado === "pendiente") return true;
  return permiso.estado === "aprobado" && zonedDateTimeToUtc(permiso.fecha, permiso.desde) > ahora.getTime();
}
