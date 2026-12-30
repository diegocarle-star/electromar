"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  armarFilasExcelHorasExtra,
  formatoDuracionMin,
  formatoHoraCorta,
  rangoMesActualAR,
  registroPorUsuarioHorasExtra,
  tieneMensajeNuevoHoraExtra,
  tipoDiaFecha,
} from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { EstadoHoraExtra, HoraExtra } from "@/lib/horas-extra/tipos";
import { diasDelMes, esBisiesto, fechaCorta } from "@/lib/novedades/fechas";
import { ChipCruzaMedianoche, ChipEstadoHoraExtra, ChipRetroactiva } from "./estado-chip";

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

type VistaAdminTab = "pedidos" | "registro";
type FiltroEstadoAdmin = EstadoHoraExtra | "todas";

export function VistaAdminHorasExtra({
  lista,
  feriados,
  hoy,
  yoId,
}: {
  lista: HoraExtra[];
  feriados: string[];
  hoy: string;
  yoId: string;
}) {
  const feriadosSet = useMemo(() => new Set(feriados), [feriados]);
  const mesActual = useMemo(() => rangoMesActualAR(hoy), [hoy]);

  const [tab, setTab] = useState<VistaAdminTab>("pedidos");

  // Filtros de Pedidos
  const [estadoFiltro, setEstadoFiltro] = useState<FiltroEstadoAdmin>("pendiente");
  const [personaFiltro, setPersonaFiltro] = useState<string>("");
  const [desdePedidos, setDesdePedidos] = useState<string>("");
  const [hastaPedidos, setHastaPedidos] = useState<string>("");

  // Filtros de Registro por usuario + Excel
  const [mesInput, setMesInput] = useState<string>(hoy.slice(0, 7));
  const [desdeReg, setDesdeReg] = useState<string>(mesActual.desde);
  const [hastaReg, setHastaReg] = useState<string>(mesActual.hasta);
  const [exportando, setExportando] = useState(false);
  const [errorExport, setErrorExport] = useState("");

  const personas = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of lista) {
      if (!map.has(h.perfilId)) map.set(h.perfilId, h.autorNombre?.trim() || "Usuario");
    }
    return [...map.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [lista]);

  const pedidosFiltrados = useMemo(() => {
    return lista.filter((h) => {
      if (estadoFiltro !== "todas" && h.estado !== estadoFiltro) return false;
      if (personaFiltro && h.perfilId !== personaFiltro) return false;
      if (desdePedidos && h.fecha < desdePedidos) return false;
      if (hastaPedidos && h.fecha > hastaPedidos) return false;
      return true;
    });
  }, [lista, estadoFiltro, personaFiltro, desdePedidos, hastaPedidos]);

  const cantPendientes = useMemo(() => lista.filter((h) => h.estado === "pendiente").length, [lista]);

  const registro = useMemo(
    () => registroPorUsuarioHorasExtra(lista, feriadosSet, { desde: desdeReg, hasta: hastaReg }),
    [lista, feriadosSet, desdeReg, hastaReg],
  );

  const totalesRegistro = useMemo(() => {
    return registro.reduce(
      (acc, r) => ({
        rendidasMin: acc.rendidasMin + r.rendidasMin,
        rendidasHabilMin: acc.rendidasHabilMin + r.rendidasHabilMin,
        rendidasFindeFeriadoMin: acc.rendidasFindeFeriadoMin + r.rendidasFindeFeriadoMin,
        cantRendidas: acc.cantRendidas + r.cantRendidas,
        aprobadasSinRendirMin: acc.aprobadasSinRendirMin + r.aprobadasSinRendirMin,
        cantAprobadasSinRendir: acc.cantAprobadasSinRendir + r.cantAprobadasSinRendir,
        pendientesMin: acc.pendientesMin + r.pendientesMin,
        cantPendientes: acc.cantPendientes + r.cantPendientes,
        cantRechazadas: acc.cantRechazadas + r.cantRechazadas,
      }),
      {
        rendidasMin: 0,
        rendidasHabilMin: 0,
        rendidasFindeFeriadoMin: 0,
        cantRendidas: 0,
        aprobadasSinRendirMin: 0,
        cantAprobadasSinRendir: 0,
        pendientesMin: 0,
        cantPendientes: 0,
        cantRechazadas: 0,
      },
    );
  }, [registro]);

  function cambiarMes(yyyyMm: string) {
    setMesInput(yyyyMm);
    if (!/^\d{4}-\d{2}$/.test(yyyyMm)) return;
    const [anio, mes] = yyyyMm.split("-").map(Number);
    const ultimo = mes === 2 ? (esBisiesto(anio) ? 29 : 28) : diasDelMes(mes);
    setDesdeReg(`${yyyyMm}-01`);
    setHastaReg(`${yyyyMm}-${String(ultimo).padStart(2, "0")}`);
  }

  async function exportarExcel() {
    setErrorExport("");
    setExportando(true);
    try {
      const { resumen, detalle } = armarFilasExcelHorasExtra(lista, feriadosSet, desdeReg, hastaReg);
      if (detalle.length === 0) {
        setErrorExport(TEXTOS_HORAS_EXTRA.sinDatosExportar);
        setExportando(false);
        return;
      }
      const XLSX = await cargarSheetJS();
      const wb = XLSX.utils.book_new();

      const wsResumen = XLSX.utils.json_to_sheet(resumen);
      wsResumen["!cols"] = [
        { wch: 24 },
        { wch: 15 },
        { wch: 20 },
        { wch: 24 },
        { wch: 23 },
        { wch: 16 },
        { wch: 15 },
        { wch: 24 },
        { wch: 16 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, wsResumen, "Resumen por usuario");

      const wsDetalle = XLSX.utils.json_to_sheet(detalle);
      wsDetalle["!cols"] = [
        { wch: 12 },
        { wch: 22 },
        { wch: 22 },
        { wch: 11 },
        { wch: 11 },
        { wch: 16 },
        { wch: 14 },
        { wch: 22 },
        { wch: 12 },
        { wch: 36 },
        { wch: 20 },
        { wch: 28 },
        { wch: 22 },
        { wch: 28 },
        { wch: 42 },
        { wch: 18 },
      ];
      XLSX.utils.book_append_sheet(wb, wsDetalle, "Detalle");

      const sufijo = desdeReg && hastaReg ? `${desdeReg}_a_${hastaReg}` : hoy;
      XLSX.writeFile(wb, `horas-extra-${sufijo}.xlsx`);
    } catch {
      setErrorExport("No pudimos generar el Excel. Probá de nuevo.");
    } finally {
      setExportando(false);
    }
  }

  const claseTab = (activa: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-chico border px-4 py-2 text-sm transition-colors ${
      activa
        ? "border-borde-ok bg-verde-suave font-semibold text-verde-texto"
        : "border-linea bg-superficie font-medium text-oscuro hover:bg-rosa-suave"
    }`;

  return (
    <div className="pantalla-ancha space-y-6">
      <div>
        <h2 className="titulo">{TEXTOS_HORAS_EXTRA.tituloAdmin}</h2>
        <p className="bajada">{TEXTOS_HORAS_EXTRA.bajadaAdmin}</p>
      </div>

      <div role="tablist" aria-label="Vistas de Horas extra" className="flex flex-wrap gap-2">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "pedidos"}
          onClick={() => setTab("pedidos")}
          className={claseTab(tab === "pedidos")}
        >
          <span>{TEXTOS_HORAS_EXTRA.tabPedidosAdmin}</span>
          {cantPendientes > 0 && (
            <span className="rounded-full bg-bordo px-2 py-0.5 text-xs font-semibold text-white">{cantPendientes}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "registro"}
          onClick={() => setTab("registro")}
          className={claseTab(tab === "registro")}
        >
          {TEXTOS_HORAS_EXTRA.tabRegistroAdmin}
        </button>
      </div>

      {tab === "pedidos" ? (
        <section aria-label="Pedidos de horas extra" className="space-y-4">
          {/* Filtros */}
          <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="adm-he-estado" className="block text-xs font-semibold text-gris">
                Estado
              </label>
              <select
                id="adm-he-estado"
                value={estadoFiltro}
                onChange={(e) => setEstadoFiltro(e.target.value as FiltroEstadoAdmin)}
                className="campo mt-1 w-full"
              >
                <option value="pendiente">Pendientes de aprobar</option>
                <option value="aprobada">Aprobadas · falta rendir</option>
                <option value="rendida">Rendidas (asentadas)</option>
                <option value="rechazada">Rechazadas</option>
                <option value="anulada">Anuladas</option>
                <option value="cancelada">Canceladas</option>
                <option value="todas">Todas</option>
              </select>
            </div>
            <div>
              <label htmlFor="adm-he-persona" className="block text-xs font-semibold text-gris">
                Usuario
              </label>
              <select
                id="adm-he-persona"
                value={personaFiltro}
                onChange={(e) => setPersonaFiltro(e.target.value)}
                className="campo mt-1 w-full"
              >
                <option value="">Todos</option>
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adm-he-desde" className="block text-xs font-semibold text-gris">
                Desde
              </label>
              <input
                id="adm-he-desde"
                type="date"
                value={desdePedidos}
                onChange={(e) => setDesdePedidos(e.target.value)}
                className="campo mt-1 w-full"
              />
            </div>
            <div>
              <label htmlFor="adm-he-hasta" className="block text-xs font-semibold text-gris">
                Hasta
              </label>
              <input
                id="adm-he-hasta"
                type="date"
                value={hastaPedidos}
                onChange={(e) => setHastaPedidos(e.target.value)}
                className="campo mt-1 w-full"
              />
            </div>
          </div>

          {pedidosFiltrados.length === 0 ? (
            <p className="panel text-sm text-gris">{TEXTOS_HORAS_EXTRA.sinPedidosAdmin}</p>
          ) : (
            <div className="tabla-contenedor">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-linea bg-superficie-2 text-xs font-semibold text-gris">
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Día y horario</th>
                    <th className="px-4 py-3">Duración</th>
                    <th className="px-4 py-3">Tarea / motivo</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linea-suave">
                  {pedidosFiltrados.map((h) => {
                    const esPropio = h.perfilId === yoId;
                    const msgNuevo = !esPropio && tieneMensajeNuevoHoraExtra(h, "admin");
                    const tipoDia =
                      tipoDiaFecha(h.fecha, feriadosSet) === "finde_feriado" ? "Finde / feriado" : "Hábil";
                    return (
                      <tr key={h.id} className="hover:bg-superficie-2/60">
                        <td className="px-4 py-3 font-medium text-oscuro">
                          {h.autorNombre ?? "Usuario"}
                          {esPropio && <span className="ml-1.5 text-xs font-semibold text-gris">(tuyo)</span>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-tinta">{fechaCorta(h.fecha)}</div>
                          <div className="text-xs text-gris">
                            {formatoHoraCorta(h.horaDesde)} a {formatoHoraCorta(h.horaHasta)} · {tipoDia}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-semibold text-oscuro tabular-nums">
                          {formatoDuracionMin(h.duracionMin)}
                        </td>
                        <td className="max-w-xs px-4 py-3">
                          <p className="line-clamp-2 text-tinta">{h.tarea}</p>
                          {h.solicitadoPor && <p className="mt-0.5 text-xs text-gris">Solicitó: {h.solicitadoPor}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <ChipEstadoHoraExtra estado={h.estado} />
                            {h.retroactiva && <ChipRetroactiva />}
                            {h.cruzaMedianoche && <ChipCruzaMedianoche />}
                            {msgNuevo && (
                              <span className="inline-flex items-center gap-1 rounded-[11px] bg-bordo px-2 py-0.5 text-xs font-semibold text-white">
                                {TEXTOS_HORAS_EXTRA.mensajeNuevo}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            href={`/admin/horas-extra/${h.id}`}
                            className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
                          >
                            Abrir →
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section aria-label="Registro por usuario" className="space-y-5">
          <div className="panel flex flex-wrap items-end justify-between gap-4">
            <div className="grid flex-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="reg-mes" className="block text-xs font-semibold text-gris">
                  Mes rápido
                </label>
                <input
                  id="reg-mes"
                  type="month"
                  value={mesInput}
                  onChange={(e) => cambiarMes(e.target.value)}
                  className="campo mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="reg-desde" className="block text-xs font-semibold text-gris">
                  Desde
                </label>
                <input
                  id="reg-desde"
                  type="date"
                  value={desdeReg}
                  onChange={(e) => {
                    setMesInput("");
                    setDesdeReg(e.target.value);
                  }}
                  className="campo mt-1 w-full"
                />
              </div>
              <div>
                <label htmlFor="reg-hasta" className="block text-xs font-semibold text-gris">
                  Hasta
                </label>
                <input
                  id="reg-hasta"
                  type="date"
                  value={hastaReg}
                  onChange={(e) => {
                    setMesInput("");
                    setHastaReg(e.target.value);
                  }}
                  className="campo mt-1 w-full"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={exportando || registro.length === 0}
              onClick={exportarExcel}
              className="boton min-h-11"
            >
              {exportando ? "Exportando…" : TEXTOS_HORAS_EXTRA.exportarExcel}
            </button>
          </div>

          {errorExport && (
            <p role="alert" className="aviso aviso-error text-sm">
              {errorExport}
            </p>
          )}

          {/* Tarjetas totales del período */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="panel">
              <p className="text-xs font-semibold text-gris">Total rendidas</p>
              <p className="mt-1 text-2xl font-bold text-ok tabular-nums">
                {formatoDuracionMin(totalesRegistro.rendidasMin)}
              </p>
              <p className="mt-0.5 text-xs text-gris">{totalesRegistro.cantRendidas} pedidos</p>
            </div>
            <div className="panel">
              <p className="text-xs font-semibold text-gris">Rendidas · día hábil</p>
              <p className="mt-1 text-2xl font-bold text-oscuro tabular-nums">
                {formatoDuracionMin(totalesRegistro.rendidasHabilMin)}
              </p>
            </div>
            <div className="panel">
              <p className="text-xs font-semibold text-gris">Rendidas · finde / feriado</p>
              <p className="mt-1 text-2xl font-bold text-oscuro tabular-nums">
                {formatoDuracionMin(totalesRegistro.rendidasFindeFeriadoMin)}
              </p>
            </div>
            <div className="panel">
              <p className="text-xs font-semibold text-gris">Aprobadas sin rendir</p>
              <p className="mt-1 text-2xl font-bold text-bordo tabular-nums">
                {formatoDuracionMin(totalesRegistro.aprobadasSinRendirMin)}
              </p>
              <p className="mt-0.5 text-xs text-gris">{totalesRegistro.cantAprobadasSinRendir} pedidos</p>
            </div>
          </div>

          {registro.length === 0 ? (
            <p className="panel text-sm text-gris">{TEXTOS_HORAS_EXTRA.sinPedidosAdmin}</p>
          ) : (
            <div className="tabla-contenedor">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-linea bg-superficie-2 text-xs font-semibold text-gris">
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Rendidas</th>
                    <th className="px-4 py-3">Hábil</th>
                    <th className="px-4 py-3">Finde / feriado</th>
                    <th className="px-4 py-3">Aprob. sin rendir</th>
                    <th className="px-4 py-3">Pendientes</th>
                    <th className="px-4 py-3">Rechazadas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linea-suave tabular-nums">
                  {registro.map((r) => (
                    <tr key={r.perfilId} className="hover:bg-superficie-2/60">
                      <td className="px-4 py-3 font-semibold text-oscuro">{r.nombre}</td>
                      <td className="px-4 py-3 font-semibold text-ok">
                        {formatoDuracionMin(r.rendidasMin)}{" "}
                        <span className="text-xs font-normal text-gris">({r.cantRendidas})</span>
                      </td>
                      <td className="px-4 py-3 text-tinta">{formatoDuracionMin(r.rendidasHabilMin)}</td>
                      <td className="px-4 py-3 text-tinta">{formatoDuracionMin(r.rendidasFindeFeriadoMin)}</td>
                      <td className="px-4 py-3 text-bordo">
                        {formatoDuracionMin(r.aprobadasSinRendirMin)}{" "}
                        <span className="text-xs font-normal text-gris">({r.cantAprobadasSinRendir})</span>
                      </td>
                      <td className="px-4 py-3 text-tinta">
                        {formatoDuracionMin(r.pendientesMin)}{" "}
                        <span className="text-xs text-gris">({r.cantPendientes})</span>
                      </td>
                      <td className="px-4 py-3 text-gris">{r.cantRechazadas}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-linea bg-superficie-2 font-semibold text-oscuro tabular-nums">
                    <td className="px-4 py-3">Total ({registro.length} usuarios)</td>
                    <td className="px-4 py-3 text-ok">
                      {formatoDuracionMin(totalesRegistro.rendidasMin)} ({totalesRegistro.cantRendidas})
                    </td>
                    <td className="px-4 py-3">{formatoDuracionMin(totalesRegistro.rendidasHabilMin)}</td>
                    <td className="px-4 py-3">{formatoDuracionMin(totalesRegistro.rendidasFindeFeriadoMin)}</td>
                    <td className="px-4 py-3 text-bordo">
                      {formatoDuracionMin(totalesRegistro.aprobadasSinRendirMin)} ({totalesRegistro.cantAprobadasSinRendir})
                    </td>
                    <td className="px-4 py-3">
                      {formatoDuracionMin(totalesRegistro.pendientesMin)} ({totalesRegistro.cantPendientes})
                    </td>
                    <td className="px-4 py-3">{totalesRegistro.cantRechazadas}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
