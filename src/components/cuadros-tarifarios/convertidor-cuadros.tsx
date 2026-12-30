"use client";

import Script from "next/script";
import { useId, useMemo, useState } from "react";
import { Paso } from "@/components/convertidor/paso";
import { leerLibro } from "@/lib/cuadros-tarifarios/leer";
import { planesDe, resultadoFinal, type Archivo, type DatosPlan } from "@/lib/cuadros-tarifarios/armar";
import { guardarDatos, leerDatosGuardados } from "@/lib/cuadros-tarifarios/guardados";
import type { Bloque, Celda, Hallazgo, Hoja } from "@/lib/cuadros-tarifarios/tipos";
import { TEXTOS as T } from "@/lib/cuadros-tarifarios/textos";
import { hoyAR, partes } from "@/lib/novedades/fechas";

// SheetJS servido desde el propio portal (public/vendor/), igual que el
// convertidor Farmanexus: la CSP no permite scripts de otros sitios.
const SHEETJS_URL = "/vendor/xlsx-0.20.3.full.min.js";

/** La parte de SheetJS que usa esta pantalla (leer todas las solapas como matriz). */
type LectorXLSX = {
  read: (data: Uint8Array, opts: { type: "array"; cellDates: boolean }) => { SheetNames: string[]; Sheets: Record<string, unknown> };
  utils: { sheet_to_json: (ws: unknown, opts: { header: 1; raw: true; defval: null }) => Celda[][] };
};
const lector = () => (window as unknown as { XLSX?: LectorXLSX }).XLSX;

/** Lo que se está escribiendo en el formulario de un plan (todavía sin validar). */
type Borrador = { tipo: "" | "I" | "P"; comercializable: "" | "0" | "1"; tasa: string };

const aBorrador = (d?: DatosPlan): Borrador =>
  d
    ? { tipo: d.tipo, comercializable: String(d.comercializable) as "0" | "1", tasa: String(d.tasaPorcentaje).replace(".", ",") }
    : { tipo: "", comercializable: "", tasa: "" };

/** "2,5" o "2.5" -> 2.5; null si no es un porcentaje entre 0 y 100. */
function leerTasa(t: string): number | null {
  const s = t.trim().replace(/\s|%/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= 100 ? n : null;
}

/** Período que corresponde presentar ahora: el mes siguiente al de hoy en Argentina. */
function periodoEsperado(): number {
  const { anio, mes } = partes(hoyAR());
  return mes === 12 ? (anio + 1) * 100 + 1 : anio * 100 + mes + 1;
}

const pct = (n: number) => `${n.toLocaleString("es-AR", { maximumFractionDigits: 4 })} %`;

function Hallazgos({ items, tono }: { items: Hallazgo[]; tono: "error" | "aviso" }) {
  return (
    <ul className="space-y-2">
      {items.map((h, i) => (
        <li key={i} className={`aviso ${tono === "error" ? "aviso-error" : "aviso-atencion"}`}>
          {h.mensaje}
          {h.donde && <span className={`mt-0.5 block text-[13px] ${tono === "error" ? "" : "text-gris"}`}>En {h.donde}.</span>}
        </li>
      ))}
    </ul>
  );
}

export function ConvertidorCuadros() {
  const formId = useId();
  const [libListo, setLibListo] = useState(false);
  const [libError, setLibError] = useState(false);
  const [archivo, setArchivo] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [lectura, setLectura] = useState<{ bloques: Bloque[]; hallazgos: Hallazgo[] } | null>(null);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);

  // Datos por plan guardados en el navegador (se leen al montar, no en el servidor).
  const [guardados, setGuardados] = useState<Record<string, DatosPlan>>({});
  const [puedeGuardar, setPuedeGuardar] = useState(true);
  const [noSeGuardo, setNoSeGuardo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState<Record<string, Borrador>>({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);

  const planes = useMemo(() => (lectura ? planesDe(lectura.bloques) : []), [lectura]);
  const faltanDatos = planes.some((p) => !guardados[p.clave]);
  const mostrarFormulario = editando || faltanDatos;

  // Con cualquier error (de lectura o de armado) no hay archivos: nunca un CSV incompleto.
  const resultado = useMemo(
    () => (lectura ? resultadoFinal(lectura, guardados, { periodoEsperado: periodoEsperado() }) : null),
    [lectura, guardados],
  );

  const cargar = async (f: File) => {
    const XLSX = lector();
    if (!XLSX) return;
    setArchivo(f.name);
    setLectura(null);
    setErrorLectura(null);
    try {
      const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: "array", cellDates: false });
      const hojas: Hoja[] = wb.SheetNames.map((nombre) => ({
        nombre,
        celdas: XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: null }),
      }));
      const l = leerLibro(hojas);
      // Lo guardado en el navegador se lee recién acá (localStorage no existe en
      // el servidor). Lo cargado en esta misma visita pisa a lo guardado.
      const { datos, disponible } = leerDatosGuardados();
      const todos = { ...datos, ...guardados };
      setGuardados(todos);
      setPuedeGuardar(disponible);
      setLectura(l);
      // Arranca el formulario con lo guardado para los planes de este Excel.
      setBorrador(Object.fromEntries(planesDe(l.bloques).map((p) => [p.clave, aBorrador(todos[p.clave])])));
      setIntentoGuardar(false);
      setEditando(false);
    } catch {
      setErrorLectura(T.noSeLeyo);
    }
  };

  const abrirEdicion = () => {
    setBorrador(Object.fromEntries(planes.map((p) => [p.clave, aBorrador(guardados[p.clave])])));
    setIntentoGuardar(false);
    setEditando(true);
  };

  const cambiar = (clave: string, campo: keyof Borrador, valor: string) =>
    setBorrador((b) => ({ ...b, [clave]: { ...(b[clave] ?? aBorrador()), [campo]: valor } }));

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    setIntentoGuardar(true);
    const nuevos: Record<string, DatosPlan> = {};
    for (let idx = 0; idx < planes.length; idx++) {
      const p = planes[idx];
      const b = borrador[p.clave] ?? aBorrador();
      const tasa = leerTasa(b.tasa);
      if (!b.tipo || !b.comercializable || tasa === null) {
        const campo = !b.tipo ? "tipo" : !b.comercializable ? "com" : "tasa";
        document.getElementById(`${campo}-${formId}-${idx}`)?.focus();
        return; // los errores se muestran en cada campo
      }
      nuevos[p.clave] = { tipo: b.tipo, comercializable: b.comercializable === "1" ? 1 : 0, tasaPorcentaje: tasa };
    }
    const todos = { ...guardados, ...nuevos };
    setGuardados(todos);
    setNoSeGuardo(puedeGuardar && !guardarDatos(todos));
    setEditando(false);
  };

  const descargar = (a: Archivo) => {
    const url = URL.createObjectURL(new Blob([a.contenido], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = a.nombre;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const errores = resultado?.hallazgos.filter((h) => h.gravedad === "error") ?? [];
  const avisos = resultado?.hallazgos.filter((h) => h.gravedad === "aviso") ?? [];
  // Mientras falten datos de un plan, el error ya se ve en el paso 2: no se repite en la revisión.
  const erroresVisibles = mostrarFormulario ? errores.filter((h) => !/^Faltan el tipo de plan/.test(h.mensaje)) : errores;

  return (
    <>
      <Script
        src={SHEETJS_URL}
        strategy="afterInteractive"
        onReady={() => {
          setLibListo(true);
          setErrorLectura((prev) => (prev === T.todaviaCargando ? null : prev));
        }}
        onError={() => setLibError(true)}
      />

      <div className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
        <Paso n={1} titulo={T.paso1}>
          <label
            htmlFor="excel-precios"
            onDragOver={(e) => {
              e.preventDefault();
              setArrastrando(true);
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrastrando(false);
              const f = e.dataTransfer.files[0];
              if (!f) return;
              if (!libListo) {
                if (!libError) setErrorLectura(T.todaviaCargando);
                return;
              }
              cargar(f);
            }}
            className={`flex cursor-pointer items-center gap-4 rounded-medio border-2 border-dashed px-5 py-5 transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-bordo ${
              arrastrando ? "border-verde bg-verde-suave" : archivo ? "border-bordo bg-rosa-suave" : "border-linea bg-papel hover:border-gris"
            }`}
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-medio bg-superficie text-bordo" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="h-6 w-6">
                <path d="M12 16V4m-5 5 5-5 5 5M5 20h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="min-w-0">
              <span className="block font-semibold break-words text-tinta">{archivo ?? T.elegir}</span>
              <span className="block text-sm text-gris">{archivo ? T.reemplazar : T.elegirNota}</span>
            </span>
            <input
              id="excel-precios"
              type="file"
              accept=".xlsx,.xls"
              disabled={!libListo}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) cargar(f);
                e.target.value = "";
              }}
            />
          </label>
          {!libListo && !libError && <p className="mt-3 text-sm text-gris">{T.preparando}</p>}
          {libError && (
            <p role="alert" className="aviso aviso-error mt-3">
              {T.sinLector}
            </p>
          )}
          {errorLectura && (
            <p role="alert" className="aviso aviso-error mt-3">
              {errorLectura}
            </p>
          )}
        </Paso>

        {lectura && planes.length > 0 && (
          <Paso n={2} titulo={T.paso2}>
            {!puedeGuardar && <p className="aviso mb-4">{T.sinGuardar}</p>}
            {noSeGuardo && <p className="aviso aviso-atencion mb-4">{T.guardadoSoloAhora}</p>}

            {mostrarFormulario ? (
              <form onSubmit={guardar} noValidate>
                <p className="mb-4 max-w-[70ch] text-sm text-gris">{T.paso2Nota}</p>
                <ul className="space-y-3">
                  {planes.map((p, idx) => {
                    const b = borrador[p.clave] ?? aBorrador();
                    const tasaMal = intentoGuardar && leerTasa(b.tasa) === null;
                    const id = `${formId}-${idx}`;
                    return (
                      <li key={p.clave} className="rounded-medio border border-linea-suave bg-superficie-2 p-4">
                        <p className="font-semibold text-oscuro">
                          {p.plan} <span className="font-normal text-gris">· {p.empresa}</span>
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-3">
                          <div>
                            <label htmlFor={`tipo-${id}`} className="mb-1.5 block text-sm font-semibold">
                              {T.tipo}
                            </label>
                            <select
                              id={`tipo-${id}`}
                              className="campo"
                              value={b.tipo}
                              onChange={(e) => cambiar(p.clave, "tipo", e.target.value)}
                              aria-invalid={intentoGuardar && !b.tipo}
                              aria-describedby={intentoGuardar && !b.tipo ? `tipo-${id}-error` : undefined}
                            >
                              <option value="">{T.elegirOpcion}</option>
                              <option value="I">{T.integral}</option>
                              <option value="P">{T.parcial}</option>
                            </select>
                            {intentoGuardar && !b.tipo && (
                              <p id={`tipo-${id}-error`} role="alert" className="mt-1 text-[13px] text-error">
                                {T.faltaTipo}
                              </p>
                            )}
                          </div>
                          <div>
                            <label htmlFor={`com-${id}`} className="mb-1.5 block text-sm font-semibold">
                              {T.comercializable}
                            </label>
                            <select
                              id={`com-${id}`}
                              className="campo"
                              value={b.comercializable}
                              onChange={(e) => cambiar(p.clave, "comercializable", e.target.value)}
                              aria-invalid={intentoGuardar && !b.comercializable}
                              aria-describedby={intentoGuardar && !b.comercializable ? `com-${id}-error` : undefined}
                            >
                              <option value="">{T.elegirOpcion}</option>
                              <option value="1">{T.si}</option>
                              <option value="0">{T.no}</option>
                            </select>
                            {intentoGuardar && !b.comercializable && (
                              <p id={`com-${id}-error`} role="alert" className="mt-1 text-[13px] text-error">
                                {T.faltaComercializable}
                              </p>
                            )}
                          </div>
                          <div>
                            <label htmlFor={`tasa-${id}`} className="mb-1.5 block text-sm font-semibold">
                              {T.tasa}
                            </label>
                            <input
                              id={`tasa-${id}`}
                              className="campo"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder={T.tasaAyuda}
                              value={b.tasa}
                              onChange={(e) => cambiar(p.clave, "tasa", e.target.value)}
                              aria-invalid={tasaMal}
                              aria-describedby={tasaMal ? `tasa-${id}-error` : undefined}
                            />
                            {tasaMal && (
                              <p id={`tasa-${id}-error`} role="alert" className="mt-1 text-[13px] text-error">
                                {T.tasaInvalida}
                              </p>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <button type="submit" className="boton-sec mt-4">
                  {T.guardar}
                </button>
              </form>
            ) : (
              <>
                <ul className="divide-y divide-linea-suave rounded-medio border border-linea-suave">
                  {planes.map((p) => {
                    const d = guardados[p.clave];
                    return (
                      <li key={p.clave} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
                        <span className="font-semibold text-oscuro">
                          {p.plan} <span className="font-normal text-gris">· {p.empresa}</span>
                        </span>
                        <span className="text-sm text-tinta">
                          {d.tipo === "I" ? T.integral : T.parcial} · {d.comercializable ? "Se comercializa" : "No se comercializa"} · Aumento{" "}
                          {pct(d.tasaPorcentaje)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <button type="button" className="boton-sec mt-4" onClick={abrirEdicion}>
                  {T.cambiar}
                </button>
              </>
            )}
          </Paso>
        )}

        {resultado && (
          <Paso n={lectura && planes.length > 0 ? 3 : 2} titulo={T.paso3}>
            <div className="space-y-5">
              {erroresVisibles.length > 0 ? (
                <div>
                  <p className="mb-3 font-semibold text-error">{T.hayErrores}</p>
                  <Hallazgos items={erroresVisibles} tono="error" />
                </div>
              ) : (
                !mostrarFormulario && <p className="aviso aviso-ok font-semibold text-ok">{T.sinErrores}</p>
              )}
              {avisos.length > 0 && (
                <div>
                  <p className="font-semibold text-tinta">{T.paraRevisar}</p>
                  <p className="mb-3 text-sm text-gris">{T.paraRevisarNota}</p>
                  <Hallazgos items={avisos} tono="aviso" />
                </div>
              )}
            </div>
          </Paso>
        )}

        {resultado && resultado.archivos.length > 0 && !mostrarFormulario && (
          <Paso n={4} titulo={T.paso4}>
            <ul className="space-y-4">
              {resultado.archivos.map((a, i) => (
                <li key={a.rnemp} className="panel">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-oscuro">{a.empresa}</p>
                      <p className="text-sm text-gris">
                        RNEMP {a.rnemp} · Período {a.periodo} · {a.lineas.length} líneas
                      </p>
                    </div>
                    <button type="button" className={i === 0 ? "boton" : "boton-sec"} onClick={() => descargar(a)}>
                      {T.descargar}
                    </button>
                  </div>
                  <p className="mt-3 text-sm text-gris">{a.nombre}</p>
                  <details className="mt-2">
                    <summary className="enlace-accion cursor-pointer text-sm font-semibold text-bordo">{T.vistaPrevia}</summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded-chico bg-oscuro-hondo p-4 font-mono text-xs leading-relaxed text-gris-claro">
                      {a.lineas.slice(0, 5).join("\n")}
                      {a.lineas.length > 5 && `\n… (${a.lineas.length} líneas en total)`}
                    </pre>
                  </details>
                </li>
              ))}
            </ul>
            <p className="mt-4 max-w-[70ch] text-sm text-gris">{T.presentar}</p>
          </Paso>
        )}

        {resultado && resultado.archivos.length === 0 && !mostrarFormulario && errores.length > 0 && (
          <Paso n={4} titulo={T.paso4}>
            <p className="text-sm text-gris">{T.bloqueado}</p>
          </Paso>
        )}
      </div>

      <p className="mt-4 text-sm text-gris">{T.privado}</p>
    </>
  );
}
