"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icono } from "@/components/marco/icono";
import { fechaHoraARdeIso, type FiltroTipoAbm } from "@/lib/prestadores/abm";
import {
  armarFilasExcelAbmCartilla,
  etiquetaAmbitoCartilla,
  filtrarRegistrosAbmCartilla,
  textoCamposModificadosCartilla,
  type FiltroAmbitoCartilla,
  type FiltrosAbmCartilla,
} from "@/lib/prestadores/cartilla-abm";
import { hoyAR } from "@/lib/novedades/fechas";
import { TEXTOS } from "@/lib/prestadores/textos";
import type { RegistroAbmCartilla, TipoAbm } from "@/lib/prestadores/tipos";

const T = TEXTOS.cartilla.abm;
const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

type SheetJSExport = {
  utils: {
    book_new: () => unknown;
    json_to_sheet: (filas: Record<string, unknown>[]) => { "!cols"?: { wch: number }[] };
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

function PastillaTipo({ tipo }: { tipo: TipoAbm }) {
  if (tipo === "ALTA") {
    return (
      <span className="inline-flex h-[22px] items-center rounded-[11px] bg-verde-suave px-2 text-xs font-semibold text-verde-texto">
        ALTA
      </span>
    );
  }
  if (tipo === "BAJA") {
    return (
      <span className="inline-flex h-[22px] items-center rounded-[11px] bg-tinte-rojo px-2 text-xs font-semibold text-error">
        BAJA
      </span>
    );
  }
  return (
    <span className="inline-flex h-[22px] items-center rounded-[11px] bg-rosa px-2 text-xs font-semibold text-bordo">
      MODIFICACIÓN
    </span>
  );
}

type Props = {
  abierto: boolean;
  registros: RegistroAbmCartilla[];
  ambitoInicial?: FiltroAmbitoCartilla;
  onCerrar: () => void;
};

export function ExportarAbmCartillaModal({
  abierto,
  registros,
  ambitoInicial = "TODOS",
  onCerrar,
}: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const [filtros, setFiltros] = useState<FiltrosAbmCartilla>({
    ambito: ambitoInicial,
    tipo: "TODOS",
    desde: "",
    hasta: "",
  });
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const filtrados = useMemo(
    () => filtrarRegistrosAbmCartilla(registros, filtros),
    [registros, filtros],
  );
  const hayFiltro =
    filtros.ambito !== "TODOS" || filtros.tipo !== "TODOS" || Boolean(filtros.desde) || Boolean(filtros.hasta);

  const descargar = async () => {
    if (filtrados.length === 0) return;
    setError("");
    setExportando(true);
    try {
      const XLSX = await cargarSheetJS();
      const { resumen, detalle } = armarFilasExcelAbmCartilla(filtrados);
      const wb = XLSX.utils.book_new();

      const wsResumen = XLSX.utils.json_to_sheet(resumen);
      wsResumen["!cols"] = [
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 32 },
        { wch: 16 },
        { wch: 20 },
        { wch: 20 },
        { wch: 30 },
        { wch: 64 },
        { wch: 22 },
      ];
      XLSX.utils.book_append_sheet(wb, wsResumen, "ABM");

      const wsDetalle = XLSX.utils.json_to_sheet(detalle);
      wsDetalle["!cols"] = [
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 32 },
        { wch: 16 },
        { wch: 28 },
        { wch: 34 },
        { wch: 34 },
        { wch: 22 },
      ];
      XLSX.utils.book_append_sheet(wb, wsDetalle, "Detalle por campo");

      XLSX.writeFile(wb, `ABM_Cartilla_${hoyAR()}.xlsx`);
    } catch {
      setError("No se pudo generar el archivo Excel. Intentá de nuevo.");
    } finally {
      setExportando(false);
    }
  };

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="exportar-abm-cartilla-titulo"
      onClose={() => {
        setError("");
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !exportando) dialogoRef.current?.close();
      }}
    >
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
          <div>
            <h3 id="exportar-abm-cartilla-titulo" className="text-lg font-semibold text-oscuro">
              {T.titulo}
            </h3>
            <p className="mt-1 text-sm text-gris">{T.bajada}</p>
          </div>
          <button
            type="button"
            className="marco-icono-btn shrink-0"
            aria-label={TEXTOS.cerrar}
            onClick={() => dialogoRef.current?.close()}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>

        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}

        {registros.length === 0 ? (
          <p className="aviso">{T.sinRegistros}</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="abm-cart-ambito" className="mb-1 block text-xs font-semibold text-gris">
                  {T.ambitoLabel}
                </label>
                <select
                  id="abm-cart-ambito"
                  className="campo"
                  value={filtros.ambito}
                  onChange={(e) =>
                    setFiltros((p) => ({ ...p, ambito: e.target.value as FiltroAmbitoCartilla }))
                  }
                >
                  <option value="TODOS">Todos</option>
                  <option value="medica">Cartilla médica</option>
                  <option value="farmacia">Farmacias</option>
                </select>
              </div>
              <div>
                <label htmlFor="abm-cart-tipo" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.abm.tipoLabel}
                </label>
                <select
                  id="abm-cart-tipo"
                  className="campo"
                  value={filtros.tipo}
                  onChange={(e) => setFiltros((p) => ({ ...p, tipo: e.target.value as FiltroTipoAbm }))}
                >
                  <option value="TODOS">Todos</option>
                  <option value="ALTA">Altas</option>
                  <option value="MODIFICACION">Modificaciones</option>
                  <option value="BAJA">Bajas</option>
                </select>
              </div>
              <div>
                <label htmlFor="abm-cart-desde" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.abm.desdeLabel}
                </label>
                <input
                  id="abm-cart-desde"
                  type="date"
                  className="campo"
                  value={filtros.desde}
                  onChange={(e) => setFiltros((p) => ({ ...p, desde: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor="abm-cart-hasta" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.abm.hastaLabel}
                </label>
                <input
                  id="abm-cart-hasta"
                  type="date"
                  className="campo"
                  value={filtros.hasta}
                  onChange={(e) => setFiltros((p) => ({ ...p, hasta: e.target.value }))}
                />
              </div>
            </div>

            {hayFiltro && (
              <div className="flex justify-end">
                <button
                  type="button"
                  className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                  onClick={() => setFiltros({ ambito: "TODOS", tipo: "TODOS", desde: "", hasta: "" })}
                >
                  {TEXTOS.abm.limpiar}
                </button>
              </div>
            )}

            {filtrados.length === 0 ? (
              <p className="aviso">{T.sinResultadosFiltro}</p>
            ) : (
              <div className="tabla-contenedor max-h-[300px] overflow-y-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col">Fecha</th>
                      <th scope="col">Ámbito / Tipo</th>
                      <th scope="col">Razón social y cambio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtrados.slice(0, 30).map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap text-xs text-gris">{fechaHoraARdeIso(r.creadoEn)}</td>
                        <td className="whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className="text-xs font-medium text-gris">{etiquetaAmbitoCartilla(r.ambito)}</span>
                            <PastillaTipo tipo={r.tipo} />
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold text-oscuro">{r.razonSocial}</div>
                          <div className="text-xs font-medium text-bordo">{textoCamposModificadosCartilla(r)}</div>
                          <div className="mt-0.5 line-clamp-2 text-xs text-gris">{r.resumen}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-linea-suave pt-4">
          <button type="button" className="boton-sec" onClick={() => dialogoRef.current?.close()}>
            {TEXTOS.cerrar}
          </button>
          {filtrados.length > 0 && (
            <button type="button" className="boton" disabled={exportando} onClick={() => void descargar()}>
              {exportando ? T.descargando : T.descargar(filtrados.length)}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
