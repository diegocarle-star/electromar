"use client";

import { useState } from "react";
import type { FilaExcel } from "@/lib/coberturas/padron";
import { TEXTOS } from "@/lib/coberturas/textos";

// SheetJS 0.20.3 servido desde el propio portal (public/vendor/), igual que en
// las facturas: nada de scripts de otros sitios.
const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

type SheetJSExport = {
  utils: {
    book_new: () => unknown;
    json_to_sheet: (filas: Record<string, unknown>[]) => unknown;
    book_append_sheet: (libro: unknown, hoja: unknown, nombre: string) => void;
  };
  writeFile: (libro: unknown, nombre: string) => void;
};

function cargarSheetJS(): Promise<SheetJSExport> {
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

// Arma y baja el archivo en el navegador (lo usan este botón y el de pedidos).
export async function descargarExcel(filas: FilaExcel[], hoja: string, archivo: string): Promise<void> {
  const X = await cargarSheetJS();
  const libro = X.utils.book_new();
  X.utils.book_append_sheet(libro, X.utils.json_to_sheet(filas), hoja);
  X.writeFile(libro, archivo);
}

// Descarga un Excel con las filas que se le pasan (la vista ya filtrada). Los
// confidenciales vienen con su código: las filas se arman en `padron.ts`.
export function BotonExcel({ filas, hoja, archivo }: { filas: FilaExcel[]; hoja: string; archivo: string }) {
  const [exportando, setExportando] = useState(false);
  const [fallo, setFallo] = useState(false);

  const exportar = async () => {
    setExportando(true);
    setFallo(false);
    try {
      await descargarExcel(filas, hoja, archivo);
    } catch {
      setFallo(true);
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="boton-sec" onClick={exportar} disabled={exportando || filas.length === 0}>
        {exportando ? TEXTOS.exportando : TEXTOS.exportar}
      </button>
      <span role="status" className="text-sm font-semibold text-error">
        {fallo ? TEXTOS.errorExcel : ""}
      </span>
    </div>
  );
}
