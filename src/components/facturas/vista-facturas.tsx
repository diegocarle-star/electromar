"use client";

import Link from "next/link";
import { Fragment, useMemo, useState } from "react";
import type { Factura } from "@/lib/planilla/tipos";

type Props = {
  facturas: Factura[];
  origen: "google" | "demo";
  leidaEn: string;
  avisos: string[];
  puedeVerSalud: boolean;
};

type Orden = "fecha" | "total" | "prestador";
type Estado = "todas" | "sin-controlar" | "controladas";

const pesos = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

const fechaCorta = (iso: string | null, texto: string) => {
  if (!iso) return texto || "—";
  const [f, h] = iso.split("T");
  const [, m, d] = f.split("-");
  return `${d}/${m} ${h}`;
};

const hace = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "hace menos de un minuto";
  const m = Math.round(s / 60);
  return m === 1 ? "hace 1 minuto" : `hace ${m} minutos`;
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// SheetJS 0.20.3 servido desde el propio portal (public/vendor/), no desde
// cdn.sheetjs.com: un tercero comprometido ya no puede meter código acá. Es el
// archivo oficial sin cambios (sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT).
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

function EstadoControl({ f }: { f: Factura }) {
  if (f.controlado === true)
    return <span className="inline-block rounded-chico bg-papel px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-ok">Controlada</span>;
  if (f.controlado === false)
    return <span className="inline-block rounded-chico bg-bordo px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-white">Sin controlar</span>;
  return <span className="text-sm text-gris" title={f.controladoTexto || undefined}>{f.controladoTexto || "Sin dato"}</span>;
}

function Enlace({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold whitespace-nowrap text-bordo underline-offset-4 hover:underline">
      {children}
    </a>
  );
}

export function VistaFacturas({ facturas, origen, leidaEn, avisos, puedeVerSalud }: Props) {
  const [texto, setTexto] = useState("");
  const [emisor, setEmisor] = useState("todos");
  const [ente, setEnte] = useState("todos");
  const [estado, setEstado] = useState<Estado>("todas");
  const [semana, setSemana] = useState("todas");
  const [orden, setOrden] = useState<{ por: Orden; desc: boolean }>({ por: "fecha", desc: true });
  const [vista, setVista] = useState<"facturas" | "prestadores">("facturas");
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [limite, setLimite] = useState(50);
  const [exportando, setExportando] = useState(false);

  const entes = useMemo(() => [...new Set(facturas.map((f) => f.ente).filter(Boolean))].sort(), [facturas]);
  const semanas = useMemo(
    () => [...new Set(facturas.map((f) => f.semana).filter(Boolean))].sort((a, b) => b.slice(-10).split("/").reverse().join("").localeCompare(a.slice(-10).split("/").reverse().join(""))),
    [facturas],
  );

  const filtradas = useMemo(() => {
    const q = sinTildes(texto.trim());
    const lista = facturas.filter(
      (f) =>
        (emisor === "todos" || f.emisor === emisor) &&
        (ente === "todos" || f.ente === ente) &&
        (semana === "todas" || f.semana === semana) &&
        (estado === "todas" || (estado === "sin-controlar" ? f.controlado !== true : f.controlado === true)) &&
        (!q || sinTildes(`${f.prestador} ${f.cuit} ${f.nroFactura} ${f.observaciones}`).includes(q)),
    );
    const signo = orden.desc ? -1 : 1;
    return lista.sort((a, b) => {
      if (orden.por === "total") return signo * ((a.total ?? -1) - (b.total ?? -1));
      if (orden.por === "prestador") return signo * a.prestador.localeCompare(b.prestador, "es");
      return signo * (a.fechaMail ?? "").localeCompare(b.fechaMail ?? "");
    });
  }, [facturas, texto, emisor, ente, semana, estado, orden]);

  const totales = useMemo(() => {
    const suma = (l: Factura[]) => l.reduce((n, f) => n + (f.total ?? 0), 0);
    const pendientes = filtradas.filter((f) => f.controlado !== true);
    return {
      cantidad: filtradas.length,
      total: suma(filtradas),
      pendientes: pendientes.length,
      totalPendiente: suma(pendientes),
      emisores: new Set(filtradas.map((f) => f.cuit || f.prestador)).size,
    };
  }, [filtradas]);

  const porPrestador = useMemo(() => {
    const m = new Map<string, { nombre: string; emisor: string; cuit: string; facturas: number; total: number; pendientes: number }>();
    for (const f of filtradas) {
      const k = f.cuit || f.prestador;
      const g = m.get(k) ?? { nombre: f.prestador || "(sin nombre)", emisor: f.emisor, cuit: f.cuit, facturas: 0, total: 0, pendientes: 0 };
      g.facturas++;
      g.total += f.total ?? 0;
      if (f.controlado !== true) g.pendientes++;
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [filtradas]);

  const hayFiltros = texto || emisor !== "todos" || ente !== "todos" || estado !== "todas" || semana !== "todas";
  const limpiar = () => {
    setTexto("");
    setEmisor("todos");
    setEnte("todos");
    setEstado("todas");
    setSemana("todas");
  };

  const ordenarPor = (por: Orden) =>
    setOrden((o) => (o.por === por ? { por, desc: !o.desc } : { por, desc: por !== "prestador" }));
  const flecha = (por: Orden) => (orden.por === por ? (orden.desc ? " ↓" : " ↑") : "");

  const filasExport = () =>
    filtradas.map((f) => ({
      "Recibida": f.fechaMailTexto,
      "Tipo": f.emisor,
      "Prestador / Droguería": f.prestador,
      "CUIT": f.cuit,
      "Ente": f.ente,
      "Tipo factura": f.tipoFactura,
      "Nro de factura": f.nroFactura,
      "Total": f.total,
      "Período facturado": f.periodoFacturado,
      "Controlada": f.controlado === true ? "Sí" : f.controlado === false ? "No" : f.controladoTexto,
      "Observaciones": f.observaciones,
      "Semana de carga": f.semana,
      "PDF": f.linkPdf ?? "",
    }));

  const exportarExcel = async () => {
    setExportando(true);
    try {
      const X = await cargarSheetJS();
      const libro = X.utils.book_new();
      X.utils.book_append_sheet(libro, X.utils.json_to_sheet(filasExport()), "Facturas");
      if (puedeVerSalud) {
        const detalle = filtradas.flatMap((f) =>
          (f.detalle ?? []).map((l) => ({
            "Nro de factura": f.nroFactura,
            "Prestador": f.prestador,
            "Afiliado": l.afiliado,
            "Plan": l.plan,
            "Fecha de realización": l.fechaRealizacion,
            "Autorización": l.autorizacion,
            "Transacción": l.transaccion,
            "Modalidad": l.modalidad,
          })),
        );
        if (detalle.length) X.utils.book_append_sheet(libro, X.utils.json_to_sheet(detalle), "Detalle");
      }
      const hoy = new Date().toLocaleDateString("es-AR").replaceAll("/", "-");
      X.writeFile(libro, `facturas_${hoy}.xlsx`);
    } catch {
      exportarCsv();
    } finally {
      setExportando(false);
    }
  };

  // CSV con ";" y BOM: Excel en español lo abre bien con doble clic.
  const exportarCsv = () => {
    const filas = filasExport();
    if (!filas.length) return;
    const cols = Object.keys(filas[0]);
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v);
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "﻿" + [cols.join(";"), ...filas.map((f) => cols.map((c) => esc(f[c as keyof typeof f])).join(";"))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `facturas_${new Date().toLocaleDateString("es-AR").replaceAll("/", "-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const toggle = (id: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <>
      {/* Estado de la lectura */}
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gris">
        <span>
          Leída de la planilla <time dateTime={leidaEn}>{hace(leidaEn)}</time>. Los mails nuevos aparecen en menos de un minuto.
        </span>
        <Link href="/herramientas/facturas?actualizar=1" prefetch={false} className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline">
          Actualizar ahora
        </Link>
      </div>

      {origen === "demo" && (
        <p role="status" className="aviso aviso-atencion mb-6">
          <strong className="font-semibold">Datos de ejemplo.</strong> La planilla todavía no está conectada: lo que ves son
          facturas inventadas con la misma forma que las reales.
        </p>
      )}
      {avisos.map((a) => (
        <p key={a} role="alert" className="aviso aviso-error mb-4 text-error">
          {a}
        </p>
      ))}

      {/* Filtros */}
      <div className="panel">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1.3fr]">
          <div>
            <label htmlFor="buscar" className="mb-1.5 block text-sm font-semibold">Buscar</label>
            <input
              id="buscar"
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Prestador, CUIT o número de factura"
              className="campo"
            />
          </div>
          {[
            { id: "emisor", label: "Tipo", value: emisor, set: setEmisor, opciones: [["todos", "Todos"], ["Prestador", "Prestadores"], ["Droguería", "Droguerías"]] },
            { id: "ente", label: "Ente", value: ente, set: setEnte, opciones: [["todos", "Todos"], ...entes.map((e) => [e, e])] },
            { id: "estado", label: "Control", value: estado, set: (v: string) => setEstado(v as Estado), opciones: [["todas", "Todas"], ["sin-controlar", "Sin controlar"], ["controladas", "Controladas"]] },
            { id: "semana", label: "Semana de carga", value: semana, set: setSemana, opciones: [["todas", "Todas"], ...semanas.map((s) => [s, s])] },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} className="mb-1.5 block text-sm font-semibold">{f.label}</label>
              <select id={f.id} value={f.value} onChange={(e) => f.set(e.target.value)} className="campo">
                {f.opciones.map(([v, t]) => (
                  <option key={v} value={v}>{t}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
        {hayFiltros && (
          <button type="button" onClick={limpiar} className="mt-4 cursor-pointer text-sm font-semibold text-bordo underline-offset-4 hover:underline">
            Quitar filtros
          </button>
        )}
      </div>

      {/* Totales de lo filtrado */}
      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-medio border border-linea bg-linea lg:grid-cols-4" aria-live="polite">
        {[
          ["Facturas", totales.cantidad.toLocaleString("es-AR"), null],
          ["Total facturado", pesos(totales.total), null],
          ["Sin controlar", totales.pendientes.toLocaleString("es-AR"), pesos(totales.totalPendiente)],
          ["Prestadores y droguerías", totales.emisores.toLocaleString("es-AR"), null],
        ].map(([k, v, sub]) => (
          <div key={k} className="bg-superficie px-5 py-4">
            <dt className="text-sm text-gris">{k}</dt>
            <dd className="mt-1 text-xl font-semibold text-tinta">
              {v}
              {sub && <span className="ml-2 text-sm font-normal text-gris">{sub}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {/* Vista + exportación */}
      <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" aria-label="Vista" className="inline-flex rounded-chico border border-linea bg-superficie p-1">
          {[
            ["facturas", "Facturas"],
            ["prestadores", "Por prestador"],
          ].map(([v, t]) => (
            <button
              key={v}
              role="tab"
              aria-selected={vista === v}
              onClick={() => setVista(v as typeof vista)}
              className={`enlace-accion cursor-pointer rounded px-4 py-1.5 text-sm font-semibold ${vista === v ? "bg-oscuro text-white" : "text-oscuro hover:bg-superficie-2"}`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="boton-sec" onClick={exportarExcel} disabled={exportando || !filtradas.length}>
            {exportando ? "Preparando…" : "Exportar a Excel"}
          </button>
          <button type="button" className="boton-sec" onClick={exportarCsv} disabled={!filtradas.length}>
            CSV
          </button>
        </div>
      </div>

      {filtradas.length === 0 ? (
        <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
          <h3 className="text-lg font-semibold text-oscuro">No hay facturas con esos filtros</h3>
          {hayFiltros && <p className="mt-2 text-gris">Probá quitando algún filtro.</p>}
        </div>
      ) : vista === "facturas" ? (
        <div className="tabla-contenedor">
          <table className="w-full min-w-[60rem] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  <button type="button" onClick={() => ordenarPor("fecha")} className="enlace-accion cursor-pointer font-semibold hover:text-tinta">Recibida{flecha("fecha")}</button>
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">
                  <button type="button" onClick={() => ordenarPor("prestador")} className="enlace-accion cursor-pointer font-semibold hover:text-tinta">Prestador / droguería{flecha("prestador")}</button>
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">Factura</th>
                <th scope="col" className="px-3 py-3 font-semibold">Período</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">
                  <button type="button" onClick={() => ordenarPor("total")} className="enlace-accion cursor-pointer font-semibold hover:text-tinta">Total{flecha("total")}</button>
                </th>
                <th scope="col" className="px-3 py-3 font-semibold">Control</th>
                <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Enlaces</span></th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, limite).map((f) => {
                const abierta = abiertas.has(f.id);
                return (
                  <Fragment key={f.id}>
                    <tr className="align-top">
                      <td className="px-4 py-3 text-sm whitespace-nowrap text-gris">{fechaCorta(f.fechaMail, f.fechaMailTexto)}</td>
                      <td className="px-3 py-3">
                        <span className="block font-semibold text-tinta">{f.prestador || "(sin nombre)"}</span>
                        <span className="block text-sm text-gris">
                          {[f.cuit && `CUIT ${f.cuit}`, f.ente, f.emisor === "Droguería" ? "Droguería" : null].filter(Boolean).join(" · ")}
                        </span>
                        {f.observaciones && <span className="mt-1 block max-w-[48ch] text-sm text-tinta">{f.observaciones}</span>}
                      </td>
                      <td className="px-3 py-3 text-sm whitespace-nowrap">
                        {f.nroFactura ? `${f.tipoFactura} ${f.nroFactura}` : <span className="text-gris">Sin número</span>}
                      </td>
                      <td className="px-3 py-3 text-sm">{f.periodoFacturado || <span className="text-gris">—</span>}</td>
                      <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{pesos(f.total)}</td>
                      <td className="px-3 py-3"><EstadoControl f={f} /></td>
                      <td className="px-4 py-3 text-sm">
                        <span className="flex flex-col items-start gap-1">
                          <Enlace href={f.linkPdf}>Ver PDF</Enlace>
                          <Enlace href={f.linkMail}>Abrir mail</Enlace>
                          {f.lineas > 0 &&
                            (puedeVerSalud && f.detalle ? (
                              <button
                                type="button"
                                onClick={() => toggle(f.id)}
                                aria-expanded={abierta}
                                className="cursor-pointer font-semibold whitespace-nowrap text-oscuro underline-offset-4 hover:underline"
                              >
                                {abierta ? "Ocultar detalle" : `Detalle (${f.lineas})`}
                              </button>
                            ) : (
                              <span className="whitespace-nowrap text-gris">{f.lineas} {f.lineas === 1 ? "práctica" : "prácticas"}</span>
                            ))}
                        </span>
                      </td>
                    </tr>
                    {abierta && f.detalle && (
                      <tr className="bg-superficie-2">
                        <td colSpan={7} className="px-4 py-3">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="text-gris">
                                {["Afiliado", "Plan", "Realización", "Autorización", "Transacción", "Modalidad"].map((h) => (
                                  <th key={h} scope="col" className="py-1 pr-4 text-left font-semibold">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {f.detalle.map((l, i) => (
                                <tr key={i}>
                                  <td className="py-1 pr-4">{l.afiliado || "—"}</td>
                                  <td className="py-1 pr-4">{l.plan || "—"}</td>
                                  <td className="py-1 pr-4">{l.fechaRealizacion || "—"}</td>
                                  <td className="py-1 pr-4">{l.autorizacion || "—"}</td>
                                  <td className="py-1 pr-4">{l.transaccion || "—"}</td>
                                  <td className="py-1 pr-4">{l.modalidad || "—"}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {filtradas.length > limite && (
            <div className="border-t border-linea px-4 py-3">
              <button type="button" className="boton-sec" onClick={() => setLimite((l) => l + 50)}>
                Ver 50 más ({(filtradas.length - limite).toLocaleString("es-AR")} restantes)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="tabla-contenedor">
          <table className="w-full min-w-[40rem] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Prestador / droguería</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Facturas</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Sin controlar</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">Total facturado</th>
                <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Participación</span></th>
              </tr>
            </thead>
            <tbody>
              {porPrestador.map((g) => (
                <tr key={g.cuit || g.nombre}>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setTexto(g.cuit || g.nombre);
                        setVista("facturas");
                      }}
                      className="cursor-pointer text-left font-semibold text-tinta underline-offset-4 hover:underline"
                    >
                      {g.nombre}
                    </button>
                    <span className="block text-sm text-gris">{[g.emisor, g.cuit && `CUIT ${g.cuit}`].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{g.facturas}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{g.pendientes || <span className="text-gris">0</span>}</td>
                  <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{pesos(g.total)}</td>
                  <td className="w-40 px-4 py-3">
                    {/* Barra: participación en el total filtrado */}
                    <span className="block h-2 rounded-full bg-papel" aria-hidden="true">
                      <span
                        className="block h-2 rounded-full bg-oscuro"
                        style={{ width: `${totales.total ? Math.max(2, (g.total / totales.total) * 100) : 0}%` }}
                      />
                    </span>
                    <span className="sr-only">{totales.total ? Math.round((g.total / totales.total) * 100) : 0}% del total</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-4 text-sm text-gris">
        Solo lectura: los cambios se siguen haciendo en la planilla.
        {!puedeVerSalud && " Los datos de afiliados no se muestran con tu usuario."}
      </p>
    </>
  );
}
