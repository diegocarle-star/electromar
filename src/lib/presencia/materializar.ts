// Materialización diaria. Función PURA: sesiones crudas + horario efectivo por
// fecha + lista de fechas → filas de `presencia_diaria`. Nada se calcula en
// SQL; lo que acá sale se persiste tal cual por la RPC `presencia_guardar_diaria`.
//
// Reglas (spec docs/SPEC_PRESENCIA.md §5-§6, plan docs/PLAN_PRESENCIA.md Task 6):
//   - sesiones se cortan en cada medianoche de America/Argentina/Buenos_Aires;
//   - intervalos solapados (multi-dispositivo) no se cuentan dos veces;
//   - almuerzo: se descuenta SOLO el solapamiento real con la franja si el
//     horario tiene `descontar_almuerzo`; esperados restan la franja si cae
//     dentro de la ventana;
//   - excepciones `trabaja`/`libre`, `feriado`, día sin horario… el horario
//     efectivo del día llega ya resuelto (`resolverHorarioFecha`); 
//   - estado del día (`estadoDelDia`) y % (`cumplimientoPct`, tope 100);
//   - sesión abierta (ended_at = null): se corta hasta `ahora`, solo si la
//     fecha pedida es hoy.
//   - sesiones cerradas cuentan hasta `ended_at`. Días sin sesiones salen con
//     `ausente` / `sin_horario` / `libre` / `feriado` según el horario, con
//     minutos en 0. Fechas inválidas se ignoran.

import type { EstadoVista } from "../inasistencias/tipos";
import type { EstadoDia, HorarioDelDia, SesionCruda } from "./tipos";
import type { SesionDia } from "./tipos";
import { cortarPorDia, finEfectivoSesionMs, fusionarSolapados, haySesionViva, partirIntervaloPorDia, type PiezaDiaMs } from "./cortes";
import { esperadoMinutos, realesMinutos } from "./almuerzo";
import { cumplimientoPct, diaLaboralTerminado, estadoDelDia, estadoDelDiaEnCurso } from "./cumplimiento";
import { diaSemanaISO, esFechaISO, hoyEnZona, minutosDesdeMedianoche, msDe, sumarDiasISO, tiempoAMinutos } from "./fechas";

// ---------- Tipos ----------

// Horario efectivo por fecha ("AAAA-MM-DD" → HorarioDelDia | null).
export type HorarioDelDiaPorFecha = Record<string, HorarioDelDia | null>;

// Fila de public.presencia_diaria (+ perfil_id; lo agrega quien llama).
export type FilaDiaria = {
  perfil_id: string; // perfiles.id; "" si la sesión no lo trae (lo pone quien llama)
  fecha: string; // YYYY-MM-DD
  minutos_total: number; // conectados menos solapamiento real de almuerzo
  minutos_activo: number; // conectados con pestaña visible (aproporcionado por día)
  minutos_inactivo: number; // conectados sin pestaña visible (aproporcionado por día)
  minutos_esperados: number; // ventana del día; resta la franja si se descuenta
  primera_vista: string | null; // ISO timestamptz
  ultima_vista: string | null; // ISO timestamptz
  estado: EstadoDia;
  cumplimiento_pct: number | null; // round(100 * total / esperados), tope 100; null sin esperados
};

// Un día de `presencia_diaria` ya leído y superpuesto con los avisos de
// inasistencia (solo para mostrar, promediar y exportar). Lo que se guarda sigue
// siendo FilaDiaria: la superposición nunca se persiste.
export type FilaDiariaVista = Omit<FilaDiaria, "estado"> & {
  estado: EstadoVista;
  // Permisos por horas aplicados al leer (no se guardan).
  permisos?: { desde: string; hasta: string }[];
  minutos_permiso?: number;
};

// ---------- Helpers ----------

const numeroNoNegativo = (valor: unknown): number =>
  typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : 0;

// Esperados del día según el horario efectivo.
function esperadoDe(horario: HorarioDelDia | null, fecha: string): number {
  if (!horario || horario.tipo !== "trabaja") return 0;
  const dia = {
    horario_id: horario.horario_id ?? undefined,
    dia: diaSemanaISO(fecha),
    entrada: horario.entrada,
    salida: horario.salida,
  };
  return esperadoMinutos(dia, horario.almuerzo ?? null);
}

// Franja de almuerzo si el día es `trabaja` y se descuenta; si no, null.
function almuerzoDe(horario: HorarioDelDia | null): { desde: string; hasta: string; descontar: boolean } | null {
  if (!horario || horario.tipo !== "trabaja") return null;
  return horario.almuerzo ?? null;
}

// Aporte por día de `active_seconds` / `inactive_seconds`, aproporcionado a la
// duración de cada pedazo dentro de cada día. Best-effort: si la sesión no
// trae acumulados (datos inventados / sesión sin latidos), cuenta el pedazo
// como activo solo si no hay ni activo ni inactivo acumulado.
function activoInactivoPorDia(sesiones: SesionCruda[], fechasValidas: Set<string>, ahora: Date): Map<string, { activo: number; inactivo: number }> {
  const acc = new Map<string, { activo: number; inactivo: number }>();
  const ahoraMs = ahora.getTime();
  if (!Number.isFinite(ahoraMs)) return acc;

  const sumar = (fecha: string, activoMin: number, inactivoMin: number) => {
    if (!fechasValidas.has(fecha)) return;
    const previo = acc.get(fecha) ?? { activo: 0, inactivo: 0 };
    previo.activo += activoMin;
    previo.inactivo += inactivoMin;
    acc.set(fecha, previo);
  };

  for (const sesion of sesiones ?? []) {
    if (!sesion) continue;
    const inicioMs = msDe(sesion.started_at);
    if (!Number.isFinite(inicioMs)) continue;
    const finMs = finEfectivoSesionMs(sesion, ahoraMs, true);
    if (!Number.isFinite(finMs) || finMs <= inicioMs) continue;

    const duracionMs = finMs - inicioMs;
    const activoTotalMin = numeroNoNegativo(sesion.active_seconds) / 60;
    const inactivoTotalMin = numeroNoNegativo(sesion.inactive_seconds) / 60;
    const hayAcumulados = activoTotalMin + inactivoTotalMin > 0;

    let piezas: PiezaDiaMs[];
    try {
      piezas = partirIntervaloPorDia(inicioMs, finMs);
    } catch {
      piezas = [];
    }

    for (const pieza of piezas) {
      if (!fechasValidas.has(pieza.fecha)) continue;
      const piezaMin = (pieza.finMs - pieza.inicioMs) / 60_000;
      const parte = pieza.finMs - pieza.inicioMs;
      const share = duracionMs > 0 ? parte / duracionMs : 0;
      if (hayAcumulados) {
        sumar(pieza.fecha, activoTotalMin * share, inactivoTotalMin * share);
      } else {
        // Sin acumulados no se puede reconstruir qué momentos fueron visibles;
        // cuenta el pedazo como activo (mínimo honesto: tiempo conectado).
        sumar(pieza.fecha, piezaMin, 0);
      }
    }
  }
  return acc;
}

// ---------- Retención / recálculo ----------

export const RETENCION_SESIONES_DIAS = 90;

// No materializar (ni recalcular) días más viejos que la retención de
// `presencia_sesiones`: sin crudos no se puede verificar `ausente`, y
// `presencia_diaria` indefinida no debe pisarse ni fabricarse con ceros.
export function limitarInicioConRetencion(desde: string, hoy: string, retencionDias = RETENCION_SESIONES_DIAS): string {
  if (!esFechaISO(desde) || !esFechaISO(hoy)) return desde;
  const dias = Number.isInteger(retencionDias) && retencionDias > 0 ? retencionDias : RETENCION_SESIONES_DIAS;
  const minimo = sumarDiasISO(hoy, -dias);
  return desde > minimo ? desde : minimo;
}

// Días cerrados (de `desde` a ayer) que el gate diario tiene que calcular: los
// que no están en `existentes` y siempre ayer, el día cuyo cierre acaba de pasar
// (recalcularlo es idempotente y evita que quede una foto parcial).
export function fechasCerradasParaGate(desde: string, hoy: string, existentes: Set<string>): string[] {
  if (!esFechaISO(desde) || !esFechaISO(hoy)) return [];
  const ayer = sumarDiasISO(hoy, -1);
  const salida: string[] = [];
  for (let cursor = desde; cursor <= ayer; cursor = sumarDiasISO(cursor, 1)) {
    if (cursor === ayer || !existentes.has(cursor)) salida.push(cursor);
  }
  return salida;
}

// ---------- Filtros de reporte (página /presencia/reportes + export) ----------

export type FiltroReporteRapido = "" | "tarde_hoy" | "ausentes_hoy" | "fuera_horario";

export type FiltrosReporte = {
  desde?: string;
  hasta?: string;
  perfil_id?: string;
  area_id?: string | number | null;
  horario_id?: string | number | null;
  rapido?: FiltroReporteRapido | string;
};

function idPositivo(valor: unknown): number | null {
  if (valor == null || valor === "") return null;
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Conectado pero no en un día con horario `trabaja`, o con vistas fuera de la
// ventana del día. `presencia_diaria` no guarda el detalle minuto a minuto; la
// primera/última vista alcanza para los casos directos. Nunca afirma más que
// lo verificable desde los datos.
export function esFueraDeHorario(dia: Pick<FilaDiaria, "minutos_total" | "primera_vista" | "ultima_vista">, horario: HorarioDelDia | null): boolean {
  if ((dia.minutos_total ?? 0) <= 0) return false;
  if (!horario || horario.tipo !== "trabaja") return true;

  const entrada = tiempoAMinutos(horario.entrada);
  const salida = tiempoAMinutos(horario.salida);
  if (!Number.isFinite(entrada) || !Number.isFinite(salida) || salida <= entrada) return true;

  const primera = dia.primera_vista ? minutosDesdeMedianoche(new Date(dia.primera_vista)) : null;
  const ultima = dia.ultima_vista ? minutosDesdeMedianoche(new Date(dia.ultima_vista)) : null;
  if (primera == null && ultima == null) return false;
  if (primera != null && Number.isFinite(primera) && (primera < entrada || primera > salida)) return true;
  if (ultima != null && Number.isFinite(ultima) && (ultima < entrada || ultima > salida)) return true;
  return false;
}

export function filtrarReporte<T extends FilaDiariaVista>(
  filas: T[],
  filtros: FiltrosReporte,
  extra: {
    hoy?: string;
    areaIdsPorPerfil?: Map<string, number[]> | Record<string, number[]>;
    horarioPorClave?: Map<string, HorarioDelDia | null> | Record<string, HorarioDelDia | null>;
  } = {},
): T[] {
  const f = filtros ?? {};
  const perfilId = typeof f.perfil_id === "string" && f.perfil_id ? f.perfil_id : null;
  const areaId = idPositivo(f.area_id);
  const horarioId = idPositivo(f.horario_id);
  const rapido = typeof f.rapido === "string" ? f.rapido : "";
  const hoy = extra.hoy ?? "";

  const areasDe = (id: string): number[] => {
    const a = extra.areaIdsPorPerfil;
    if (!a) return [];
    return a instanceof Map ? (a.get(id) ?? []) : (a[id] ?? []);
  };
  const horarioDe = (clave: string): HorarioDelDia | null => {
    const h = extra.horarioPorClave;
    if (!h) return null;
    return h instanceof Map ? (h.get(clave) ?? null) : (h[clave] ?? null);
  };

  return (filas ?? []).filter((fila) => {
    if (!fila) return false;
    if (f.desde && fila.fecha < f.desde) return false;
    if (f.hasta && fila.fecha > f.hasta) return false;
    if (perfilId && fila.perfil_id !== perfilId) return false;
    if (areaId != null && !areasDe(fila.perfil_id).includes(areaId)) return false;
    const clave = `${fila.perfil_id}|${fila.fecha}`;
    const horario = horarioDe(clave);
    if (horarioId != null && !(horario?.tipo === "trabaja" && horario.horario_id === horarioId)) return false;

    if (rapido === "tarde_hoy" && !(fila.fecha === hoy && fila.estado === "llegada_tarde")) return false;
    // Quien avisó o está justificado no es un ausente; la ausencia no justificada sí.
    if (rapido === "ausentes_hoy" && !(fila.fecha === hoy && (fila.estado === "ausente" || fila.estado === "no_justificada"))) return false;
    if (rapido === "fuera_horario" && !esFueraDeHorario(fila, horario)) return false;

    return true;
  });
}

// ---------- Día en curso ----------

// Hoy, mientras la jornada no terminó, la fila sale con `cumplimiento_pct` null
// y `minutos_esperados > 0` (o con estado `en_curso`). Es la marca que sobrevive
// a la base: esos días no entran en el %, ni en los promedios, ni en las horas
// reales ni esperadas del período.
export function esDiaEnCurso(fila: Pick<FilaDiariaVista, "estado" | "minutos_esperados" | "cumplimiento_pct">): boolean {
  if (fila.estado === "en_curso") return true;
  return fila.cumplimiento_pct == null && Number.isFinite(fila.minutos_esperados) && fila.minutos_esperados > 0;
}

// ---------- Agregados por perfil (reportes: promedios semana / mes) ----------

export type AgregadoReporte = {
  perfil_id: string;
  perfil_nombre: string;
  perfil_usuario: string;
  dias_trabajados: number; // días con minutos_total > 0, salvo los de una inasistencia
  tardanzas: number; // estado `llegada_tarde`
  ausentes: number; // estado `ausente` o `no_justificada`
  justificadas: number; // días con ausencia justificada: no cuentan como ausencia ni entran al promedio
  avisadas: number; // días con aviso todavía sin resolver: ídem
  vacaciones: number; // días de vacaciones: ídem
  minutos_total: number;
  minutos_esperados: number;
  cumplimiento_pct: number | null; // reales/esperados topeado 100; null sin esperados
  promedio_diario_min: number; // minutos_total / días trabajados (0 si ninguno)
};

// `filas`: filas de `presencia_diaria` del período. `perfiles`: todos los
// perfiles a listar (sin filas salen con ceros). Los % salen de las sumas del
// período con `cumplimientoPct`; nunca se promedia sobre los `cumplimiento_pct`
// diarios. `materializar` produce `FilaDiaria`; acá solo se suma.
export function agregarReportePorPerfil(
  filas: FilaDiariaVista[],
  perfiles: { id: string; nombre: string; usuario: string }[],
): AgregadoReporte[] {
  const porPerfil = new Map<string, FilaDiariaVista[]>();
  for (const fila of filas ?? []) {
    if (!fila || !fila.perfil_id) continue;
    const lista = porPerfil.get(fila.perfil_id) ?? [];
    lista.push(fila);
    porPerfil.set(fila.perfil_id, lista);
  }

  const salida: AgregadoReporte[] = [];
  for (const perfil of perfiles ?? []) {
    const lista = porPerfil.get(perfil.id) ?? [];
    let minutosTotal = 0;
    let minutosEsperados = 0;
    let diasTrabajados = 0;
    let tardanzas = 0;
    let ausentes = 0;
    let justificadas = 0;
    let avisadas = 0;
    let vacaciones = 0;
    for (const fila of lista) {
      // Avisada y justificada salen de todo (promedio, días y ausencias); se
      // cuentan aparte. Se miran antes del día en curso: el aviso de hoy cuenta.
      // Las vacaciones, igual.
      if (fila.estado === "vacaciones") {
        vacaciones++;
        continue;
      }
      if (fila.estado === "aviso") {
        avisadas++;
        continue;
      }
      if (fila.estado === "justificada") {
        justificadas++;
        continue;
      }
      if (esDiaEnCurso(fila)) {
        if (fila.estado === "llegada_tarde") tardanzas++; // ya llegó tarde: eso no cambia
        if (fila.estado === "no_justificada") ausentes++; // la decisión ya está tomada
        continue;
      }
      minutosTotal += Number.isFinite(fila.minutos_total) ? fila.minutos_total : 0;
      minutosEsperados += Number.isFinite(fila.minutos_esperados) ? fila.minutos_esperados : 0;
      // Entrar al portal a avisar no es trabajar: una no justificada no es día trabajado.
      if (fila.minutos_total > 0 && fila.estado !== "no_justificada") diasTrabajados++;
      if (fila.estado === "llegada_tarde") tardanzas++;
      if (fila.estado === "ausente" || fila.estado === "no_justificada") ausentes++;
    }
    salida.push({
      perfil_id: perfil.id,
      perfil_nombre: perfil.nombre,
      perfil_usuario: perfil.usuario,
      dias_trabajados: diasTrabajados,
      tardanzas,
      ausentes,
      justificadas,
      avisadas,
      vacaciones,
      minutos_total: minutosTotal,
      minutos_esperados: minutosEsperados,
      cumplimiento_pct: cumplimientoPct(minutosTotal, minutosEsperados),
      promedio_diario_min: diasTrabajados > 0 ? minutosTotal / diasTrabajados : 0,
    });
  }
  return salida;
}

// ---------- materializar ----------

export function materializar(
  sesiones: SesionCruda[],
  horarios: HorarioDelDiaPorFecha,
  fechas: string[],
  ahora: Date = new Date(),
): FilaDiaria[] {
  const listaSesiones = sesiones ?? [];
  const horariosPorFecha = horarios ?? {};
  const fechaLista = [...new Set((fechas ?? []).filter((f) => typeof f === "string" && esFechaISO(f)))].sort();
  const fechasValidas = new Set(fechaLista);
  if (fechaLista.length === 0) return [];

  // perfil_id: una llamada materializa un perfil; se toma el primero que venga.
  let perfilId = "";
  for (const s of listaSesiones) {
    if (s && typeof s.perfil_id === "string" && s.perfil_id) {
      perfilId = s.perfil_id;
      break;
    }
  }

  // Corte por día + fusión de solapados; solo las fechas pedidas.
  const piezasCortadas: SesionDia[] = cortarPorDia(listaSesiones, ahora, { respetarUltimoLatido: true });
  const piezasPedidas = piezasCortadas.filter((p) => p && fechasValidas.has(p.fecha));
  const fusionadas = fusionarSolapados(piezasPedidas);

  const piezasPorDia = new Map<string, SesionDia[]>();
  for (const pieza of fusionadas) {
    const lista = piezasPorDia.get(pieza.fecha) ?? [];
    lista.push(pieza);
    piezasPorDia.set(pieza.fecha, lista);
  }

  const activoInactivo = activoInactivoPorDia(listaSesiones, fechasValidas, ahora);

  // Solo "hoy" puede estar en curso; los días anteriores ya terminaron.
  const hoy = hoyEnZona(ahora);
  const sesionViva = haySesionViva(listaSesiones, ahora);

  const filas: FilaDiaria[] = [];
  for (const fecha of fechaLista) {
    const horario = horariosPorFecha[fecha] ?? null;
    const piezasDia = piezasPorDia.get(fecha) ?? [];

    // Primera / última vista del día (de las piezas fusionadas; no hay nada
    // que restar: los huecos no suman, pero primera/última vista son bordes).
    let primeraMs = Number.POSITIVE_INFINITY;
    let ultimaMs = Number.NEGATIVE_INFINITY;
    for (const pieza of piezasDia) {
      const inicioMs = msDe(pieza.inicio);
      const finMs = msDe(pieza.fin);
      if (Number.isFinite(inicioMs)) primeraMs = Math.min(primeraMs, inicioMs);
      if (Number.isFinite(finMs)) ultimaMs = Math.max(ultimaMs, finMs);
    }
    const primera_vista = Number.isFinite(primeraMs) ? new Date(primeraMs).toISOString() : null;
    const ultima_vista = Number.isFinite(ultimaMs) ? new Date(ultimaMs).toISOString() : null;

    const minutos_total = realesMinutos(
      piezasDia.map((p) => ({ inicio: p.inicio, fin: p.fin })),
      almuerzoDe(horario),
    );
    const minutos_esperados = esperadoDe(horario, fecha);
    const minutos_total_redondeo = Number.isFinite(minutos_total) ? minutos_total : 0;

    const datosDia = {
      horario,
      minutos_total: minutos_total_redondeo,
      minutos_esperados,
      primera_vista,
      ultima_vista,
      feriado: horario?.tipo === "feriado",
      libre: horario?.tipo === "libre",
    };
    const esHoy = fecha === hoy;
    const estado = esHoy ? estadoDelDiaEnCurso({ ...datosDia, ahora, sesion_viva: sesionViva }) : estadoDelDia(datosDia);
    const diaNoTermino = esHoy && horario?.tipo === "trabaja" && !diaLaboralTerminado(horario, ahora, sesionViva);

    const ac = activoInactivo.get(fecha) ?? { activo: 0, inactivo: 0 };

    filas.push({
      perfil_id: perfilId,
      fecha,
      minutos_total: minutos_total_redondeo,
      minutos_activo: ac.activo,
      minutos_inactivo: ac.inactivo,
      minutos_esperados,
      primera_vista,
      ultima_vista,
      estado,
      // Mientras el día no terminó no hay % que mostrar (se completa al cerrar).
      cumplimiento_pct: diaNoTermino ? null : cumplimientoPct(minutos_total_redondeo, minutos_esperados),
    });
  }

  return filas;
}
