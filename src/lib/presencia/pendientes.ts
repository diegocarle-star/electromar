// Qué días cerrados de `presencia_diaria` hay que (re)calcular. Funciones puras.
//
// Un día cerrado es DEFINITIVO solo si se calculó en una fecha posterior a
// `fecha` (hora de Argentina): lo calculado el mismo día pudo quedar a medias
// (por ejemplo, la foto de "hoy" al mediodía). Los faltantes y los no
// definitivos se recalculan (y ayer siempre), aunque haya días posteriores ya
// guardados. Desde el 15/12 las sesiones se conservan de forma permanente, así
// que no hay tope de 90 días salvo que el llamador pase `retencionDias` explícito.

import { fechaEnZona } from "./cortes";
import { esFechaISO } from "./fechas";
import { fechasCerradasParaGate, limitarInicioConRetencion } from "./materializar";

export type DiaGuardado = { fecha: string; calculado_en: string | null | undefined };

export function esDiaDefinitivo(fecha: string, calculadoEn: string | null | undefined): boolean {
  if (!calculadoEn) return false;
  const instante = new Date(calculadoEn);
  if (Number.isNaN(instante.getTime())) return false;
  return fechaEnZona(instante) > fecha;
}

// Primer día con algo que calcular: la sesión o la asignación más vieja.
// null = no hay actividad: no se inventa nada.
// Una asignación con fecha retroactiva cuenta desde el día en que se cargó
// (`creado_en`): antes nadie podía saber que debía conectarse.
export function primerDiaConActividad(args: {
  hoy: string;
  sesiones: { started_at: string }[];
  asignaciones: { valid_from: string; creado_en?: string | null }[];
  retencionDias?: number | null;
}): string | null {
  const candidatas: string[] = [];
  for (const s of args.sesiones ?? []) {
    const ms = new Date(s?.started_at ?? "").getTime();
    if (Number.isFinite(ms)) candidatas.push(fechaEnZona(ms));
  }
  for (const a of args.asignaciones ?? []) {
    if (!a || !esFechaISO(a.valid_from ?? "")) continue;
    const creadoMs = a.creado_en ? new Date(a.creado_en).getTime() : NaN;
    const creado = Number.isFinite(creadoMs) ? fechaEnZona(creadoMs) : a.valid_from;
    candidatas.push(creado > a.valid_from ? creado : a.valid_from);
  }
  if (candidatas.length === 0) return null;
  candidatas.sort();
  const primero = candidatas[0];
  if (typeof args.retencionDias === "number" && Number.isInteger(args.retencionDias) && args.retencionDias > 0) {
    return limitarInicioConRetencion(primero, args.hoy, args.retencionDias);
  }
  return primero;
}

// Días CERRADOS (anteriores a hoy) a calcular, en orden: los que no tienen fila
// o cuya fila no es definitiva.
export function fechasPorCalcular(args: {
  hoy: string;
  primerDia: string | null;
  guardados: DiaGuardado[];
  retencionDias?: number | null;
}): string[] {
  const { hoy, primerDia } = args;
  if (!primerDia || !esFechaISO(primerDia) || !esFechaISO(hoy)) return [];
  const desde =
    typeof args.retencionDias === "number" && Number.isInteger(args.retencionDias) && args.retencionDias > 0
      ? limitarInicioConRetencion(primerDia, hoy, args.retencionDias)
      : primerDia;

  const definitivos = new Set<string>();
  for (const g of args.guardados ?? []) {
    if (g && esDiaDefinitivo(g.fecha, g.calculado_en)) definitivos.add(g.fecha);
  }
  return fechasCerradasParaGate(desde, hoy, definitivos);
}
