// Lógica pura para filtrar registros ABM (Altas, Bajas y Modificaciones) y
// armar las solapas del Excel de exportación para actualización de cartilla.

import type { RegistroAbm, TipoAbm } from "./tipos";

export type FiltroTipoAbm = "TODOS" | TipoAbm;

export type FiltrosAbm = {
  tipo: FiltroTipoAbm;
  desde: string; // YYYY-MM-DD (hora AR) o ""
  hasta: string; // YYYY-MM-DD (hora AR) o ""
};

export function fechaARdeIso(iso: string): string {
  try {
    const partes = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(iso));
    const y = partes.find((p) => p.type === "year")?.value ?? "";
    const m = partes.find((p) => p.type === "month")?.value ?? "";
    const d = partes.find((p) => p.type === "day")?.value ?? "";
    return y && m && d ? `${y}-${m}-${d}` : iso.slice(0, 10);
  } catch {
    return iso.slice(0, 10);
  }
}

export function fechaHoraARdeIso(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function filtrarRegistrosAbm(registros: RegistroAbm[], filtros: FiltrosAbm): RegistroAbm[] {
  return registros.filter((r) => {
    if (filtros.tipo !== "TODOS" && r.tipo !== filtros.tipo) return false;
    const fecha = fechaARdeIso(r.creadoEn);
    if (filtros.desde && fecha < filtros.desde) return false;
    if (filtros.hasta && fecha > filtros.hasta) return false;
    return true;
  });
}

export function textoCamposModificados(r: RegistroAbm): string {
  if (r.tipo === "ALTA") return "Alta de prestador";
  if (r.tipo === "BAJA") return "Baja de prestador";
  const campos = r.cambios.map((c) => c.campo).filter(Boolean);
  return campos.length > 0 ? campos.join(", ") : "Modificación";
}

/**
 * Arma las dos solapas del Excel ABM:
 * 1. "ABM": 1 fila por movimiento (esencialmente Nro. Prestador, Nro. Convenio,
 *    tipo de movimiento y el detalle completo del cambio).
 * 2. "Detalle por campo": 1 fila por cada campo alterado (valor anterior y nuevo),
 *    útil para filtrar en Excel por tipo de cambio (correos, teléfonos, etc.).
 */
export function armarFilasExcelAbm(registros: RegistroAbm[]) {
  const resumen = registros.map((r) => ({
    "Fecha y hora": fechaHoraARdeIso(r.creadoEn),
    "Tipo ABM": r.tipo,
    "Nro. Prestador": r.codigoPrestador ?? "",
    "Nro. Convenio": r.convenio ?? "",
    Prestador: r.prestadorNombre,
    CUIT: r.cuit ?? "",
    "Campos afectados": textoCamposModificados(r),
    "Detalle completo del cambio": r.resumen,
    "Realizado por": r.usuarioNombre,
  }));

  const detalle: Record<string, string>[] = [];
  for (const r of registros) {
    const fecha = fechaHoraARdeIso(r.creadoEn);
    if (r.cambios.length === 0) {
      detalle.push({
        "Fecha y hora": fecha,
        "Tipo ABM": r.tipo,
        "Nro. Prestador": r.codigoPrestador ?? "",
        "Nro. Convenio": r.convenio ?? "",
        Prestador: r.prestadorNombre,
        Campo: textoCamposModificados(r),
        "Valor anterior": "",
        "Valor nuevo": r.resumen,
        "Realizado por": r.usuarioNombre,
      });
      continue;
    }
    for (const c of r.cambios) {
      detalle.push({
        "Fecha y hora": fecha,
        "Tipo ABM": r.tipo,
        "Nro. Prestador": r.codigoPrestador ?? "",
        "Nro. Convenio": r.convenio ?? "",
        Prestador: r.prestadorNombre,
        Campo: c.campo,
        "Valor anterior": c.antes ?? "",
        "Valor nuevo": c.despues ?? "",
        "Realizado por": r.usuarioNombre,
      });
    }
  }

  return { resumen, detalle };
}

/** Limpia espacios y devuelve los dígitos del CBU; avisa si los dígitos no son 22. */
export function avisoCbu(cbu: string): string | null {
  const limpio = cbu.trim();
  if (!limpio) return null;
  const digitos = limpio.replace(/\D/g, "");
  if (digitos.length > 0 && digitos.length !== 22) {
    return `El CBU suele tener 22 dígitos (ingresaste ${digitos.length}).`;
  }
  return null;
}
