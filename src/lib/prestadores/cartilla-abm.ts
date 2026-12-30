// Lógica pura para filtrar y exportar a Excel el historial ABM de
// Cartilla médica y Farmacias (2 solapas: "ABM" y "Detalle por campo").

import { fechaARdeIso, fechaHoraARdeIso, type FiltroTipoAbm } from "./abm";
import type { RegistroAbmCartilla, TipoCartilla } from "./tipos";

export type FiltroAmbitoCartilla = "TODOS" | TipoCartilla;

export type FiltrosAbmCartilla = {
  ambito: FiltroAmbitoCartilla;
  tipo: FiltroTipoAbm;
  desde: string; // YYYY-MM-DD (hora AR) o ""
  hasta: string; // YYYY-MM-DD (hora AR) o ""
};

export function etiquetaAmbitoCartilla(ambito: TipoCartilla): string {
  return ambito === "medica" ? "Cartilla médica" : "Farmacia";
}

export function filtrarRegistrosAbmCartilla(
  registros: RegistroAbmCartilla[],
  filtros: FiltrosAbmCartilla,
): RegistroAbmCartilla[] {
  return registros.filter((r) => {
    if (filtros.ambito !== "TODOS" && r.ambito !== filtros.ambito) return false;
    if (filtros.tipo !== "TODOS" && r.tipo !== filtros.tipo) return false;
    const fecha = fechaARdeIso(r.creadoEn);
    if (filtros.desde && fecha < filtros.desde) return false;
    if (filtros.hasta && fecha > filtros.hasta) return false;
    return true;
  });
}

export function textoCamposModificadosCartilla(r: RegistroAbmCartilla): string {
  if (r.tipo === "ALTA") return `Alta de ${r.ambito === "medica" ? "sede" : "farmacia"}`;
  if (r.tipo === "BAJA") return `Baja de ${r.ambito === "medica" ? "sede" : "farmacia"}`;
  const campos = r.cambios.map((c) => c.campo).filter(Boolean);
  return campos.length > 0 ? campos.join(", ") : "Modificación";
}

export function armarFilasExcelAbmCartilla(registros: RegistroAbmCartilla[]) {
  const resumen = registros.map((r) => ({
    "Fecha y hora": fechaHoraARdeIso(r.creadoEn),
    Ámbito: etiquetaAmbitoCartilla(r.ambito),
    "Tipo ABM": r.tipo,
    "Razón social": r.razonSocial,
    CUIT: r.cuit ?? "",
    Localidad: r.localidad ?? "",
    Red: r.red ?? "",
    "Campos afectados": textoCamposModificadosCartilla(r),
    "Detalle completo del cambio": r.resumen,
    "Realizado por": r.usuarioNombre,
  }));

  const detalle: Record<string, string>[] = [];
  for (const r of registros) {
    const fecha = fechaHoraARdeIso(r.creadoEn);
    const ambito = etiquetaAmbitoCartilla(r.ambito);
    if (r.cambios.length === 0) {
      detalle.push({
        "Fecha y hora": fecha,
        Ámbito: ambito,
        "Tipo ABM": r.tipo,
        "Razón social": r.razonSocial,
        CUIT: r.cuit ?? "",
        Campo: textoCamposModificadosCartilla(r),
        "Valor anterior": "",
        "Valor nuevo": r.resumen,
        "Realizado por": r.usuarioNombre,
      });
      continue;
    }
    for (const c of r.cambios) {
      detalle.push({
        "Fecha y hora": fecha,
        Ámbito: ambito,
        "Tipo ABM": r.tipo,
        "Razón social": r.razonSocial,
        CUIT: r.cuit ?? "",
        Campo: c.campo,
        "Valor anterior": c.antes ?? "",
        "Valor nuevo": c.despues ?? "",
        "Realizado por": r.usuarioNombre,
      });
    }
  }

  return { resumen, detalle };
}
