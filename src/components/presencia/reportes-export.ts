// Export de reportes: arma las filas (lo que se ve), carga SheetJS 0.20.3
// servido desde el propio portal (public/vendor/) y descarga archivos.
// Mismo patrón de Coberturas. Sin datos de afiliados.

import type { FilaReporteExport } from "@/app/(portal)/presencia/reportes-acciones";
import { NOMBRE_ESTADO_VISTA } from "@/lib/presencia/textos";
import { fechaVisible, instanteVisible } from "@/lib/presencia/formato";
import { TEXTOS_PERMISOS } from "@/lib/permisos-horas/textos";
import type { FilaReporteTabla } from "./reportes-tipos";

const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

type SheetJSExport = {
  utils: {
    book_new: () => unknown;
    json_to_sheet: (filas: Record<string, unknown>[]) => unknown;
    book_append_sheet: (libro: unknown, hoja: unknown, nombre: string) => void;
  };
  writeFile: (libro: unknown, nombre: string) => void;
};

export function cargarSheetJS(): Promise<SheetJSExport> {
  const w = window as unknown as { XLSX?: SheetJSExport };
  if (w.XLSX) return Promise.resolve(w.XLSX);
  return new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = SHEETJS_URL;
    s.onload = () => (w.XLSX ? ok(w.XLSX) : mal(new Error("sin XLSX")));
    s.onerror = () => mal(new Error("no cargó"));
    document.head.appendChild(s);
  });
}

export function descargar(nombre: string, contenido: BlobPart, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export function filasExport(filas: FilaReporteTabla[]): FilaReporteExport[] {
  return filas.map((f) => ({
    Persona: f.perfil_nombre,
    Usuario: f.perfil_usuario,
    Fecha: fechaVisible(f.fecha),
    Estado: NOMBRE_ESTADO_VISTA[f.estado] ?? f.estado, // con la etiqueta del aviso; sin motivo
    "Minutos totales": Math.round(f.minutos_total),
    "Minutos activos": Math.round(f.minutos_activo),
    "Minutos inactivos": Math.round(f.minutos_inactivo),
    "Minutos esperados": Math.round(f.minutos_esperados),
    "Cumplimiento %": f.cumplimiento_pct,
    "Primera vista": instanteVisible(f.primera_vista, ""),
    "Última vista": instanteVisible(f.ultima_vista, ""),
    [TEXTOS_PERMISOS.columnaMinutos]: Math.round(f.minutos_permiso ?? 0),
  }));
}
