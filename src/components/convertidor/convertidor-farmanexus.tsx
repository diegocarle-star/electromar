"use client";

import Script from "next/script";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  convertir,
  leerPlanilla,
  nombreArchivo,
  LARGO_LINEA,
  type FormatoFecha,
  type Hallazgo,
  type SheetJS,
} from "@/lib/convertidor/farmanexus";
import { Paso } from "./paso";

// Misma librería que usa el convertidor actual, versión con correcciones de seguridad.
// SheetJS 0.20.3 servido desde el propio portal (public/vendor/), no desde
// cdn.sheetjs.com: un tercero comprometido ya no puede meter código acá. Es el
// archivo oficial sin cambios (sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT).
const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

declare global {
  interface Window {
    XLSX?: SheetJS;
  }
}

type Lectura = { hoja: string; filas: Record<string, unknown>[] };

const fechaCorta = (iso: string) => iso.split("-").reverse().join("/");

function ListaHallazgos({ items, tono }: { items: Hallazgo[]; tono: "error" | "aviso" }) {
  return (
    <ul className="space-y-2">
      {items.map((h) => (
        <li key={h.regla}>
          <details className={`rounded-chico border bg-superficie ${tono === "error" ? "border-error/40" : "border-linea"}`}>
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span>
                <span className={`block font-semibold ${tono === "error" ? "text-error" : "text-tinta"}`}>{h.regla}</span>
                <span className="block text-sm text-gris">{h.detalle}</span>
              </span>
              {h.filas.length > 0 && (
                <span className="shrink-0 rounded-full bg-papel px-2.5 py-0.5 text-sm font-semibold text-tinta">
                  {h.filas.length} {h.filas.length === 1 ? "fila" : "filas"}
                </span>
              )}
            </summary>
            {h.filas.length > 0 && (
              <div className="border-t border-linea px-4 py-3 text-sm">
                <p>
                  <span className="text-gris">Filas del Excel: </span>
                  {h.filas.slice(0, 40).join(", ")}
                  {h.filas.length > 40 && ` y ${h.filas.length - 40} más`}
                </p>
                {h.tickets.length > 0 && (
                  <p className="mt-1">
                    <span className="text-gris">Tickets: </span>
                    {h.tickets.slice(0, 20).join(", ")}
                    {h.tickets.length > 20 && ` y ${h.tickets.length - 20} más`}
                  </p>
                )}
              </div>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}

export function ConvertidorFarmanexus() {
  const [libListo, setLibListo] = useState(false);
  const [libError, setLibError] = useState(false);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [fmt, setFmt] = useState<FormatoFecha>("DD/MM/YYYY");
  const inputRef = useRef<HTMLInputElement>(null);

  const resultado = useMemo(
    () => (lectura && window.XLSX ? convertir(window.XLSX, lectura, fmt) : null),
    [lectura, fmt],
  );

  const cargar = useCallback(async (f: File) => {
    if (!window.XLSX) return;
    setArchivo(f.name);
    setLectura(null);
    setErrorLectura(null);
    const datos = new Uint8Array(await f.arrayBuffer());
    const l = leerPlanilla(window.XLSX, datos);
    if (!l.ok) return setErrorLectura(l.error);
    if (l.filas.length === 0) return setErrorLectura("El archivo no tiene filas.");
    setLectura(l);
  }, []);

  const descargar = () => {
    if (!resultado?.txt) return;
    const blob = new Blob([resultado.txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivo();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const errores = resultado?.hallazgos.filter((h) => h.gravedad === "error") ?? [];
  const avisos = resultado?.hallazgos.filter((h) => h.gravedad === "aviso") ?? [];
  const sinLineas = resultado !== null && resultado.lineas.length === 0;
  const puedeDescargar = Boolean(resultado?.txt) && errores.length === 0 && !sinLineas;

  return (
    <>
      <Script src={SHEETJS_URL} strategy="afterInteractive" onReady={() => setLibListo(true)} onError={() => setLibError(true)} />

      <div className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
        <Paso n={1} titulo="Planilla de Farmanexus">
          <label
            htmlFor="planilla"
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrando(true);
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastrando(false);
              const f = e.dataTransfer.files[0];
              if (f) cargar(f);
            }}
            className={`flex cursor-pointer items-center gap-4 rounded-medio border-2 border-dashed px-5 py-5 transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-bordo ${
              arrastrando ? "border-verde bg-verde/10" : archivo ? "border-oscuro bg-papel" : "border-linea bg-papel hover:border-gris"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-9 w-9 shrink-0 text-oscuro" aria-hidden="true">
              <path d="M12 16V4m-5 5 5-5 5 5M5 20h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="min-w-0">
              <span className="block font-semibold break-words text-tinta">{archivo ?? "Elegí o arrastrá el Excel acá"}</span>
              <span className="block text-sm text-gris">
                {archivo ? "Hacé clic o arrastrá otro archivo para reemplazarlo" : "“Detalle Facturación” de Farmanexus, hoja Base (.xlsx, .xls o .csv)"}
              </span>
            </span>
            <input
              ref={inputRef}
              id="planilla"
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={!libListo}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) cargar(f);
                e.target.value = "";
              }}
            />
          </label>
          {!libListo && !libError && <p className="mt-3 text-sm text-gris">Preparando el lector de Excel…</p>}
          {libError && (
            <p role="alert" className="mt-3 text-sm font-semibold text-error">
              No se pudo cargar el lector de Excel. Revisá la conexión a internet y recargá la página.
            </p>
          )}
          {errorLectura && (
            <p role="alert" className="aviso aviso-error mt-3 text-sm text-error">
              {errorLectura}
            </p>
          )}

          <div className="mt-5">
            <label htmlFor="formato" className="mb-1.5 block text-sm font-semibold">
              Formato de fecha
            </label>
            <select id="formato" value={fmt} onChange={(e) => setFmt(e.target.value as FormatoFecha)} className="campo max-w-sm">
              <option value="DD/MM/YYYY">DD/MM/AAAA (el que acepta Presmed)</option>
              <option value="YYYY-MM-DD">AAAA-MM-DD</option>
            </select>
          </div>
        </Paso>

        {resultado && (
          <>
            <Paso n={2} titulo="Revisión">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[1fr_1fr_1fr_1.7fr]">
                {[
                  ["Líneas en el TXT", resultado.resumen.lineas.toLocaleString("es-AR")],
                  ["Recetas (tickets)", resultado.resumen.tickets.toLocaleString("es-AR")],
                  ["Farmacias", resultado.resumen.farmacias.toLocaleString("es-AR")],
                  [
                    "Ventas",
                    resultado.resumen.desde && resultado.resumen.hasta
                      ? resultado.resumen.desde === resultado.resumen.hasta
                        ? fechaCorta(resultado.resumen.desde)
                        : `${fechaCorta(resultado.resumen.desde)} al ${fechaCorta(resultado.resumen.hasta)}`
                      : "Sin fechas",
                  ],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-sm text-gris">{k}</dt>
                    <dd className="text-lg font-semibold text-tinta">{v}</dd>
                  </div>
                ))}
              </dl>
              {resultado.resumen.descartadas > 0 && (
                <p className="mt-4 text-sm text-gris">
                  Se leyeron {resultado.resumen.filasLeidas.toLocaleString("es-AR")} filas de la hoja “{resultado.resumen.hoja}”;{" "}
                  {resultado.resumen.descartadas === 1
                    ? "1 queda afuera del TXT (ver abajo)."
                    : `${resultado.resumen.descartadas.toLocaleString("es-AR")} quedan afuera del TXT (ver abajo).`}
                </p>
              )}

              <div className="mt-6 space-y-6">
                {errores.length > 0 ? (
                  <div>
                    <h4 className="mb-1 font-semibold text-error">Hay datos que el TXT cambiaría</h4>
                    <p className="mb-3 max-w-[70ch] text-sm text-gris">
                      Estos valores no entran en el formato de Presmed y el convertidor los recortaría, así que llegarían mal.
                      Corregilos en el Excel y volvé a cargarlo.
                    </p>
                    <ListaHallazgos items={errores} tono="error" />
                  </div>
                ) : (
                  <p className="aviso aviso-ok font-semibold text-ok">
                    Ningún dato se recorta: todas las líneas tienen {LARGO_LINEA} caracteres y los valores entran completos.
                  </p>
                )}

                {avisos.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-semibold text-tinta">Para revisar</h4>
                    <p className="mb-3 max-w-[70ch] text-sm text-gris">
                      No impiden generar el archivo, pero conviene mirarlos antes de importar.
                    </p>
                    <ListaHallazgos items={avisos} tono="aviso" />
                  </div>
                )}
              </div>
            </Paso>

            <Paso n={3} titulo="Descargar el archivo para Presmed">
              <button type="button" className="boton" disabled={!puedeDescargar} onClick={descargar}>
                Descargar TXT
              </button>
              <p className="mt-3 text-sm text-gris">
                {sinLineas
                  ? "No hay filas con documento y código de farmacia: no hay nada para generar."
                  : errores.length > 0
                    ? "La descarga se habilita cuando no quedan datos que se recorten."
                    : `Se descarga como ${nombreArchivo()}. Es el mismo archivo que genera el convertidor anterior.`}
              </p>

              <details className="mt-5">
                <summary className="cursor-pointer text-sm font-semibold text-oscuro">Ver las primeras 20 líneas</summary>
                <pre className="mt-3 max-h-96 overflow-auto rounded-chico bg-oscuro-hondo p-4 font-mono text-xs leading-relaxed text-gris-claro">
                  {resultado.lineas.slice(0, 20).join("\n")}
                  {resultado.lineas.length > 20 && `\n… (${resultado.lineas.length} líneas en total)`}
                </pre>
              </details>
            </Paso>
          </>
        )}
      </div>

      <p className="mt-4 text-sm text-gris">
        La planilla se procesa en esta computadora: no se sube a ningún servidor ni se guarda en el portal.
      </p>
    </>
  );
}
