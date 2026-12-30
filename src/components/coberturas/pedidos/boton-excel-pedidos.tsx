"use client";

import { useState } from "react";
import { exportarPedidos } from "@/app/(portal)/coberturas/pedidos/bandeja-acciones";
import { descargarExcel } from "@/components/coberturas/boton-excel";
import type { FiltrosPedidos } from "@/lib/coberturas/pedidos-vista";
import { TEXTOS } from "@/lib/coberturas/textos";

// Excel de TODO lo que cumple los filtros (no solo la página): se pide al
// servidor en el momento de apretar, con las mismas columnas y reglas de
// confidenciales de siempre.
export function BotonExcelPedidos({ filtros, deshabilitado }: { filtros: FiltrosPedidos; deshabilitado: boolean }) {
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportar = async () => {
    setExportando(true);
    setError(null);
    try {
      const r = await exportarPedidos(filtros);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      await descargarExcel(r.filas, "Pedidos", r.archivo);
    } catch {
      setError(TEXTOS.errorExcel);
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="boton-sec" onClick={exportar} disabled={exportando || deshabilitado}>
        {exportando ? TEXTOS.exportando : TEXTOS.exportar}
      </button>
      <span role="status" className="text-sm font-semibold text-error">
        {error ?? ""}
      </span>
    </div>
  );
}
