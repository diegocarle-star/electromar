// Fechas AAAA-MM-DD y superposición de avisos sobre los días de Presencia.
// Funciones puras, sin "server-only", probadas en pruebas/inasistencias.
import type { EstadoDia } from "../presencia/tipos";
import type { AvisoDias, EstadoAviso, EstadoVista } from "./tipos";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DIA = 86_400_000;

function aUtc(iso: string): number {
  const [, a, m, d] = ISO.exec(iso) ?? [];
  return Date.UTC(Number(a), Number(m) - 1, Number(d));
}

// ¿Es una fecha real (no 30 de febrero)?
export function esFechaIso(valor: unknown): valor is string {
  if (typeof valor !== "string" || !ISO.test(valor)) return false;
  return new Date(aUtc(valor)).toISOString().slice(0, 10) === valor;
}

// Días de `a` a `b` (positivo si b es posterior).
export const diasEntre = (a: string, b: string): number => Math.round((aUtc(b) - aUtc(a)) / MS_DIA);

const MES = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function rangoDelMes(mes: unknown): { desde: string; hasta: string } | null {
  const m = typeof mes === "string" ? MES.exec(mes) : null;
  if (!m) return null;
  const ultimo = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(ultimo).padStart(2, "0")}` };
}

// Pendientes (avisadas) primero; después, por fecha de inicio descendente.
export function ordenarParaAdmin<T extends { estado: string; desde: string }>(filas: readonly T[]): T[] {
  const peso = (f: T) => (f.estado === "avisada" ? 0 : 1);
  return [...filas].sort((a, b) => peso(a) - peso(b) || (a.desde < b.desde ? 1 : a.desde > b.desde ? -1 : 0));
}

const SIN_CAMBIO: ReadonlySet<EstadoDia> = new Set<EstadoDia>(["feriado", "libre", "sin_horario"]);
const VISTA_DEL_AVISO = {
  avisada: "aviso",
  justificada: "justificada",
  no_justificada: "no_justificada",
  vacaciones: "vacaciones",
} as const;

// Lo vigente (no cancelado) de esa persona que cubre el día, como estado de
// pantalla; null si no hay. Las vacaciones ganan sobre una inasistencia. No mira
// el horario: eso lo decide quien llama.
export function estadoDelAviso(perfilId: string, fecha: string, avisos: readonly AvisoDias[]): EstadoAviso | null {
  const delDia = avisos.filter((a) => a.perfil_id === perfilId && a.estado !== "cancelada" && a.desde <= fecha && fecha <= a.hasta);
  const aviso = delDia.find((a) => a.estado === "vacaciones") ?? delDia[0];
  return aviso && aviso.estado !== "cancelada" ? VISTA_DEL_AVISO[aviso.estado] : null;
}

// Feriado, libre y sin horario mandan. En cualquier otro día cubierto por un
// aviso no cancelado de esa persona, el aviso reemplaza al estado (entrar al
// portal a avisar suma minutos y no debe verse como "llegada tarde").
export function superponer(
  estado: EstadoDia,
  perfilId: string,
  fecha: string,
  avisos: readonly AvisoDias[],
): EstadoVista {
  if (SIN_CAMBIO.has(estado)) return estado;
  return estadoDelAviso(perfilId, fecha, avisos) ?? estado;
}

// Superpone los avisos a una lista de días de Presencia (filas ya leídas, nunca
// las que se guardan). Sin avisos devuelve las mismas filas con el mismo estado.
// Admite "justificada" de entrada: un día que un permiso cubre entero.
export function superponerFilas<T extends { perfil_id: string; fecha: string; estado: EstadoDia | "justificada" }>(
  filas: readonly T[],
  avisos: readonly AvisoDias[],
): (Omit<T, "estado"> & { estado: EstadoVista })[] {
  const porPerfil = new Map<string, AvisoDias[]>();
  for (const a of avisos) porPerfil.set(a.perfil_id, [...(porPerfil.get(a.perfil_id) ?? []), a]);
  return filas.map((f) => {
    const propios = porPerfil.get(f.perfil_id) ?? [];
    const estado =
      f.estado === "justificada"
        ? (estadoDelAviso(f.perfil_id, f.fecha, propios) ?? f.estado)
        : superponer(f.estado, f.perfil_id, f.fecha, propios);
    // "aviso", "justificada" y "vacaciones" salen del promedio: sin porcentaje (lo guardado trae 0).
    const sinPorcentaje = estado === "aviso" || estado === "justificada" || estado === "vacaciones";
    return sinPorcentaje && "cumplimiento_pct" in f ? { ...f, estado, cumplimiento_pct: null } : { ...f, estado };
  });
}

// Una celda del calendario semanal: el estado del día ya superpuesto; y si no
// hay fila (día futuro o sin calcular) pero el horario de ese día es "trabaja",
// el aviso igual se ve. Sin aviso y sin fila no hay estado (null).
export function estadoDeCelda(
  estadoDelDia: EstadoDia | null,
  trabaja: boolean,
  perfilId: string,
  fecha: string,
  avisos: readonly AvisoDias[],
): EstadoVista | null {
  if (estadoDelDia) return superponer(estadoDelDia, perfilId, fecha, avisos);
  return trabaja ? estadoDelAviso(perfilId, fecha, avisos) : null;
}
