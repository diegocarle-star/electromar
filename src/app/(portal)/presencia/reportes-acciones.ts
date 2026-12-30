"use server";

// Reportes de presencia (/presencia/reportes). Exportación CSV (`;` + BOM
// UTF-8, texto plano) y Excel (SheetJS vendorizado en el navegador; acá se
// verifica admin y se entregan las filas ya armadas por la vista filtrada).
//
// Toda acción arranca con exigirAdmin(). Sin datos de afiliados ni coordenadas;
// solo personal + agregados de presencia_diaria. Nada de logs con PII.

import { exigirAdmin } from "@/lib/auth";
import { hoyEnZona } from "@/lib/presencia/fechas";
import { celdaCsv } from "@/lib/presencia/formato";

export type FilaReporteExport = Record<string, string | number | null>;

export type ResultadoExportCSV = { nombreArchivo: string; contenido: string };
export type ResultadoExportExcel = { nombreArchivo: string; filas: FilaReporteExport[] };

function columnasDe(filas: FilaReporteExport[]): string[] {
  if (filas.length === 0) return [];
  const vistas = new Set<string>();
  for (const fila of filas) {
    for (const clave of Object.keys(fila ?? {})) vistas.add(clave);
  }
  return [...vistas];
}

function limpiarFilas(filas: FilaReporteExport[]): FilaReporteExport[] {
  const entrada = Array.isArray(filas) ? filas : [];
  const salida: FilaReporteExport[] = [];
  for (const fila of entrada) {
    if (!fila || typeof fila !== "object") continue;
    const limpia: FilaReporteExport = {};
    for (const [clave, valor] of Object.entries(fila)) {
      if (typeof clave !== "string" || clave === "") continue;
      if (valor === null || typeof valor === "string" || (typeof valor === "number" && Number.isFinite(valor))) limpia[clave] = valor;
      else if (valor !== undefined) limpia[clave] = String(valor);
    }
    salida.push(limpia);
  }
  return salida;
}

export async function exportarReporteCSV(filasEntrada: FilaReporteExport[]): Promise<ResultadoExportCSV> {
  await exigirAdmin();

  const filas = limpiarFilas(filasEntrada);
  const columnas = columnasDe(filas);
  const cuerpo = [
    columnas.join(";"),
    ...filas.map((fila) => columnas.map((c) => celdaCsv(fila[c])).join(";")),
  ].join("\r\n");

  return {
    nombreArchivo: `presencia-reporte-${hoyEnZona(new Date())}.csv`,
    // BOM UTF-8 (\uFEFF) + `;` + texto plano. Fechas y horas ya vienen en hora de Argentina.
    contenido: "\uFEFF" + cuerpo,
  };
}

export async function exportarReporteExcel(filasEntrada: FilaReporteExport[]): Promise<ResultadoExportExcel> {
  await exigirAdmin();

  return {
    nombreArchivo: `presencia-reporte-${hoyEnZona(new Date())}.xlsx`,
    filas: limpiarFilas(filasEntrada),
  };
}
