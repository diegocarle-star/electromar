import { ajustarHojaExcel } from "@/lib/coberturas/importar-pedidos/hoja-excel";
import type { HojaLeida } from "@/lib/coberturas/importar/tipos";

// SheetJS 0.20.3 servido desde el propio portal (public/vendor/), igual que en
// las facturas: nada de scripts de otros sitios.
const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

type SheetJSLectura = {
  read: (datos: ArrayBuffer, opciones: { type: "array" }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: { sheet_to_json: (hoja: unknown, opciones: { header: 1; raw: boolean; defval: string }) => unknown[][] };
};

function cargarSheetJS(): Promise<SheetJSLectura> {
  const w = window as unknown as { XLSX?: SheetJSLectura };
  if (w.XLSX) return Promise.resolve(w.XLSX);
  return new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = SHEETJS_URL;
    s.onload = () => (w.XLSX ? ok(w.XLSX) : mal(new Error("sin XLSX")));
    s.onerror = () => mal(new Error("no cargó"));
    document.head.appendChild(s);
  });
}

// Lee todas las hojas del Excel como arreglos de filas (lo que espera el
// importador). El archivo no sale del navegador; por defecto convierte las celdas
// a texto (`raw: false`, padrón) o conserva tipos nativos con `{ raw: true }` (pedidos).
export async function leerHojasDelExcel(
  archivo: File,
  opciones: { raw?: boolean } = {},
): Promise<HojaLeida[]> {
  const X = await cargarSheetJS();
  const libro = X.read(await archivo.arrayBuffer(), { type: "array" });
  const raw = opciones.raw === true;
  return libro.SheetNames.map((nombre) => {
    const hoja = libro.Sheets[nombre];
    const filas = X.utils.sheet_to_json(hoja, { header: 1, raw, defval: "" });
    // En modo raw (pedidos): porcentajes como texto, celdas combinadas y comentarios.
    return raw ? { nombre, ...ajustarHojaExcel(hoja, filas) } : { nombre, filas };
  });
}
