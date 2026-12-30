// Cómo un permiso aprobado cambia un día de Presencia (spec
// docs/SPEC_PERMISOS_HORAS.md, sección 6). Funciones puras: se ajusta al leer;
// lo guardado en presencia_diaria no cambia.
import { estadoDelAviso, superponerFilas } from "../inasistencias/dias";
import type { AvisoDias } from "../inasistencias/tipos";
import { UMBRAL_A1_MIN } from "../presencia/alertas";
import { cumplimientoPct, esTarde, estadoDelDia } from "../presencia/cumplimiento";
import { hoyEnZona, tiempoAMinutos, zonedDateTimeToUtc } from "../presencia/fechas";
import { esDiaEnCurso } from "../presencia/materializar";
import type { EstadoDia, HorarioDelDia } from "../presencia/tipos";
import type { PermisoDia, TramoPermiso } from "./tipos";

// `horarios`: horario efectivo por clave `${perfil}|${fecha}`.
export type ContextoPermisos = { permisos: readonly PermisoDia[]; horarios: Record<string, HorarioDelDia | null> };

// Lo que se necesita de una fila de presencia_diaria para ajustarla.
export type FilaDiariaBase = {
  perfil_id: string;
  fecha: string;
  minutos_total: number;
  minutos_esperados: number;
  primera_vista: string | null;
  ultima_vista: string | null;
  estado: EstadoDia;
  cumplimiento_pct: number | null;
};

export type FilaAjustada<T> = Omit<T, "estado"> & {
  estado: EstadoDia | "justificada";
  permisos?: TramoPermiso[];
  minutos_permiso?: number;
};

export type PermisoHoy = { hasta: string; en_curso: boolean; fin_ms: number };

type Horario = Extract<HorarioDelDia, { tipo: "trabaja" }>;
type Rango = { inicio: number; fin: number }; // minutos desde la medianoche

const aHora = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, "0")}:${String(minutos % 60).padStart(2, "0")}`;

// Tramos ordenados; los pisados o pegados quedan en uno.
function unir(tramos: readonly TramoPermiso[]): Rango[] {
  const salida: Rango[] = [];
  const rangos = tramos.map((t) => ({ inicio: tiempoAMinutos(t.desde), fin: tiempoAMinutos(t.hasta) }));
  for (const r of rangos.filter((x) => x.fin > x.inicio).sort((a, b) => a.inicio - b.inicio)) {
    const ultimo = salida[salida.length - 1];
    if (ultimo && r.inicio <= ultimo.fin) ultimo.fin = Math.max(ultimo.fin, r.fin);
    else salida.push({ ...r });
  }
  return salida;
}

const comun = (a: Rango, b: Rango) => Math.max(0, Math.min(a.fin, b.fin) - Math.max(a.inicio, b.inicio));

// Parte de los tramos dentro de la jornada, sin el almuerzo si se descuenta.
export function minutosDePermiso(horario: HorarioDelDia | null, tramos: readonly TramoPermiso[]): number {
  if (horario?.tipo !== "trabaja") return 0;
  const jornada = { inicio: tiempoAMinutos(horario.entrada), fin: tiempoAMinutos(horario.salida) };
  const a = horario.almuerzo;
  const almuerzo = a?.descontar ? { inicio: tiempoAMinutos(a.desde), fin: tiempoAMinutos(a.hasta) } : null;
  return unir(tramos).reduce((total, r) => {
    const dentro = { inicio: Math.max(r.inicio, jornada.inicio), fin: Math.min(r.fin, jornada.fin) };
    if (dentro.fin <= dentro.inicio) return total;
    return total + (dentro.fin - dentro.inicio) - (almuerzo ? comun(dentro, almuerzo) : 0);
  }, 0);
}

function correrVentana(horario: Horario, tramos: readonly TramoPermiso[]): Horario {
  const entrada = tiempoAMinutos(horario.entrada);
  const salida = tiempoAMinutos(horario.salida);
  const rangos = unir(tramos).filter((r) => r.fin > entrada && r.inicio < salida);
  // Si al correrse por un permiso cae en el almuerzo descontado, salta al otro
  // lado: en ese rato nadie tiene que estar.
  const a = horario.almuerzo?.descontar ? horario.almuerzo : null;
  const [desde, hasta] = a ? [tiempoAMinutos(a.desde), tiempoAMinutos(a.hasta)] : [0, 0];
  let nuevaEntrada = entrada;
  for (const r of rangos) {
    if (r.inicio > nuevaEntrada + horario.tolerancia_llegada_min || r.fin <= nuevaEntrada) continue;
    const fin = a && r.fin >= desde && r.fin < hasta ? hasta : r.fin;
    nuevaEntrada = Math.min(salida, fin);
  }
  let nuevaSalida = salida;
  for (const r of [...rangos].reverse()) {
    if (r.fin < nuevaSalida - horario.tolerancia_salida_min || r.inicio >= nuevaSalida) continue;
    const inicio = a && r.inicio > desde && r.inicio <= hasta ? desde : r.inicio;
    nuevaSalida = Math.max(entrada, inicio);
  }
  // Con tolerancias, un permiso que deja unos minutos libres puede tocar las dos
  // puntas: se corre solo una, para que la ventana no quede al revés.
  if (nuevaEntrada >= nuevaSalida) {
    const desdeLaEntrada = rangos.some((r) => r.inicio <= entrada) && nuevaEntrada < salida;
    if (desdeLaEntrada || nuevaSalida <= entrada) nuevaSalida = salida;
    else nuevaEntrada = entrada;
  }
  // Nunca una ventana vacía o al revés: queda el horario original.
  if (nuevaEntrada >= nuevaSalida) return horario;
  return { ...horario, entrada: aHora(nuevaEntrada), salida: aHora(nuevaSalida) };
}

// El horario con la entrada o la salida corridas por los permisos que las tocan.
export function horarioConPermisos(horario: HorarioDelDia | null, tramos: readonly TramoPermiso[]): HorarioDelDia | null {
  return horario?.tipo === "trabaja" ? correrVentana(horario, tramos) : horario;
}

// Hoy, sin terminar: solo se corrigen "llegada tarde" y "ausente".
function estadoEnCurso(fila: FilaDiariaBase, horario: Horario, ahora: Date): EstadoDia {
  const tolerancia = horario.tolerancia_llegada_min;
  if (fila.estado === "llegada_tarde" && !esTarde(fila.primera_vista, horario.entrada, tolerancia)) return "en_curso";
  if (fila.estado === "ausente") {
    const umbral = zonedDateTimeToUtc(fila.fecha, horario.entrada) + Math.max(UMBRAL_A1_MIN, tolerancia) * 60_000;
    if (ahora.getTime() < umbral) return "en_curso";
  }
  return fila.estado;
}

const SIN_AJUSTE: ReadonlySet<EstadoDia> = new Set<EstadoDia>(["feriado", "libre", "sin_horario"]);

function ajustarFila<T extends FilaDiariaBase>(fila: T, tramos: TramoPermiso[], horario: Horario, ahora: Date): FilaAjustada<T> {
  const permiso = minutosDePermiso(horario, tramos);
  if (permiso <= 0) return fila;
  const marca = { permisos: tramos.map((t) => ({ desde: t.desde, hasta: t.hasta })), minutos_permiso: permiso };
  const resto = fila.minutos_esperados - permiso;
  // Nunca quedan horas a favor: lo trabajado de más vuelve a exigirse, hasta la jornada.
  const exigido = Math.max(0, resto, Math.min(fila.minutos_total, fila.minutos_esperados));
  // Los permisos cubren todo el día (cambió el horario, o dos contiguos) y no trabajó.
  if (exigido === 0) return { ...fila, ...marca, estado: "justificada", minutos_esperados: 0, cumplimiento_pct: null };
  // Cubierto pero trabajó algo: no hay hora de entrada ni de salida que cumplir.
  if (resto <= 0) {
    const cubierto = { ...fila, ...marca, minutos_esperados: exigido };
    if (esDiaEnCurso(fila)) return { ...cubierto, estado: "en_curso" };
    return { ...cubierto, estado: "a_tiempo", cumplimiento_pct: cumplimientoPct(fila.minutos_total, exigido) };
  }

  const corrido = correrVentana(horario, tramos);
  const base = { ...fila, ...marca, minutos_esperados: exigido };
  if (esDiaEnCurso(fila)) return { ...base, estado: estadoEnCurso(fila, corrido, ahora) };
  const estado = estadoDelDia({
    horario: corrido,
    minutos_total: fila.minutos_total,
    minutos_esperados: exigido,
    primera_vista: fila.primera_vista,
    ultima_vista: fila.ultima_vista,
  });
  return { ...base, estado, cumplimiento_pct: cumplimientoPct(fila.minutos_total, exigido) };
}

// Ajusta los días con permiso aprobado. Los demás salen igual que entraron.
// Se aplica ANTES de superponer las faltas: una falta manda.
export function ajustarFilas<T extends FilaDiariaBase>(filas: readonly T[], ctx: ContextoPermisos, ahora: Date): FilaAjustada<T>[] {
  const porDia = new Map<string, PermisoDia[]>();
  for (const p of ctx.permisos) {
    const clave = `${p.perfil_id}|${p.fecha}`;
    porDia.set(clave, [...(porDia.get(clave) ?? []), p]);
  }
  return filas.map((fila) => {
    const clave = `${fila.perfil_id}|${fila.fecha}`;
    const tramos = porDia.get(clave);
    const horario = ctx.horarios[clave];
    if (!tramos || horario?.tipo !== "trabaja" || SIN_AJUSTE.has(fila.estado)) return fila;
    return ajustarFila(fila, [...tramos].sort((a, b) => a.desde.localeCompare(b.desde)), horario, ahora);
  });
}

// Los días presentes de una pantalla: permisos y después faltas. En un día con
// un aviso no cancelado de esa persona el permiso no cuenta (spec P8).
export function aplicarPermisosYAvisos<T extends FilaDiariaBase>(
  filas: readonly T[],
  ctx: ContextoPermisos,
  avisos: readonly AvisoDias[],
  ahora: Date,
) {
  const permisos = ctx.permisos.filter((p) => !estadoDelAviso(p.perfil_id, p.fecha, avisos));
  return superponerFilas(ajustarFilas(filas, { ...ctx, permisos }, ahora), avisos);
}

// El permiso en curso ahora ([desde, hasta): en el minuto de fin ya terminó);
// si no hay, el último que terminó hoy. Para la lista en vivo y las alertas.
export function permisoDeHoy(perfilId: string, permisos: readonly PermisoDia[], ahora: Date): PermisoHoy | null {
  const hoy = hoyEnZona(ahora);
  const ahoraMs = ahora.getTime();
  let terminado: PermisoHoy | null = null;
  for (const r of unir(permisos.filter((p) => p.perfil_id === perfilId && p.fecha === hoy))) {
    const hasta = aHora(r.fin);
    if (ahoraMs < zonedDateTimeToUtc(hoy, aHora(r.inicio))) break;
    const finMs = zonedDateTimeToUtc(hoy, hasta);
    if (ahoraMs < finMs) return { hasta, en_curso: true, fin_ms: finMs };
    terminado = { hasta, en_curso: false, fin_ms: finMs };
  }
  return terminado;
}
