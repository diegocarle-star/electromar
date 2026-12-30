"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import {
  anexarItemsArancelesAction,
  buscarArancelesAction,
  finalizarImportacionArancelesAction,
  importarConvenioArancelesAction,
  iniciarLoteArancelesAction,
} from "@/app/(portal)/herramientas/aranceles/acciones";
import {
  formatearFechaAr,
  formatearMonedaAr,
  formatearPeriodo,
  normalizarFiltro,
  partirEnLotes,
  validarPayloadImportacion,
} from "@/lib/aranceles/formato";
import { TEXTOS } from "@/lib/aranceles/textos";
import type {
  ConvenioResumen,
  LoteArancelesResumen,
  RegionArancel,
  ResultadoBusquedaAranceles,
} from "@/lib/aranceles/tipos";

type Props = {
  ultimoLote: LoteArancelesResumen | null;
  convenios: ConvenioResumen[];
  esAdmin: boolean;
};

const CHUNK_SIZE = 500;

export function VistaAranceles({ ultimoLote, convenios, esAdmin }: Props) {
  // Filtros de consulta
  const [region, setRegion] = useState<string>("TODAS");
  const [convenioId, setConvenioId] = useState<number | null>(null);
  const [busquedaConv, setBusquedaConv] = useState<string>("");
  const [menuConvAbierto, setMenuConvAbierto] = useState<boolean>(false);
  const [indiceConvActivo, setIndiceConvActivo] = useState<number>(-1);
  const [periodo, setPeriodo] = useState<string>("2026-10-01");
  const [texto, setTexto] = useState<string>("");
  const [soloSinCodigo, setSoloSinCodigo] = useState<boolean>(false);
  const [pagina, setPagina] = useState<number>(1);
  const convInputRef = useRef<HTMLInputElement | null>(null);

  // Resultados
  const [resultado, setResultado] = useState<ResultadoBusquedaAranceles | null>(null);
  const [errorBusqueda, setErrorBusqueda] = useState<string | null>(null);
  const [buscando, startBuscar] = useTransition();

  // Importador admin
  const [mostrarImportador, setMostrarImportador] = useState<boolean>(false);
  const [progreso, setProgreso] = useState<{ actual: number; total: number; nombre: string } | null>(null);
  const [msgImport, setMsgImport] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const conveniosFiltrados = useMemo(() => {
    const q = normalizarFiltro(busquedaConv);
    return convenios.filter((c) => {
      if (region !== "TODAS" && c.region !== region) return false;
      if (!q) return true;
      return normalizarFiltro(c.nombre).includes(q);
    });
  }, [convenios, region, busquedaConv]);

  function seleccionarConvenio(conv: ConvenioResumen | null) {
    setConvenioId(conv ? conv.id : null);
    setBusquedaConv(conv ? conv.nombre : "");
    setMenuConvAbierto(false);
    setIndiceConvActivo(-1);
    if (conv) {
      ejecutarBusqueda({ convenioId: conv.id, pagina: 1 });
    } else if (texto.trim().length >= 2) {
      ejecutarBusqueda({ convenioId: null, pagina: 1 });
    } else {
      setResultado(null);
    }
  }

  const convenioSeleccionado = useMemo(
    () => (convenioId ? convenios.find((c) => c.id === convenioId) ?? null : null),
    [convenios, convenioId]
  );

  const totalItemsCargados = useMemo(
    () => convenios.reduce((acc, c) => acc + c.vigencias.reduce((a, v) => a + v.cantidadItems, 0), 0),
    [convenios]
  );

  const totalNoCargados =
    (ultimoLote?.pendientes.length ?? 0) +
    (ultimoLote?.excluidos.length ?? 0) +
    (ultimoLote?.sinAranceles.length ?? 0);

  function ejecutarBusqueda(opts?: {
    convenioId?: number | null;
    region?: string;
    periodo?: string;
    texto?: string;
    soloSinCodigo?: boolean;
    pagina?: number;
  }) {
    const cId = opts && "convenioId" in opts ? opts.convenioId ?? null : convenioId;
    const reg = opts?.region ?? region;
    const per = opts && "periodo" in opts ? opts.periodo ?? "" : periodo;
    const txt = opts && "texto" in opts ? opts.texto ?? "" : texto;
    const ssc = opts?.soloSinCodigo ?? soloSinCodigo;
    const pag = opts?.pagina ?? 1;

    setPagina(pag);
    setErrorBusqueda(null);

    if (!cId && txt.trim().length < 2) {
      setResultado(null);
      return;
    }

    startBuscar(async () => {
      const res = await buscarArancelesAction({
        convenioId: cId,
        region: reg === "TODAS" ? null : reg,
        periodo: per || null,
        texto: txt,
        soloSinCodigo: ssc,
        pagina: pag,
        porPagina: 50,
      });
      if (!res.ok) {
        setErrorBusqueda(res.error);
        setResultado(null);
      } else {
        setResultado(res.data);
      }
    });
  }

  function onSubmitBusqueda(e: React.FormEvent) {
    e.preventDefault();
    ejecutarBusqueda({ pagina: 1 });
  }

  function limpiarFiltros() {
    setRegion("TODAS");
    setConvenioId(null);
    setBusquedaConv("");
    setMenuConvAbierto(false);
    setIndiceConvActivo(-1);
    setPeriodo("2026-10-01");
    setTexto("");
    setSoloSinCodigo(false);
    setPagina(1);
    setResultado(null);
    setErrorBusqueda(null);
  }

  async function manejarImportacion(e: React.FormEvent) {
    e.preventDefault();
    setMsgImport(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMsgImport({ tipo: "error", texto: TEXTOS.importar.errorArchivo });
      return;
    }

    let parsed: unknown;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      setMsgImport({ tipo: "error", texto: TEXTOS.importar.errorArchivo });
      return;
    }

    const validado = validarPayloadImportacion(parsed);
    if (!validado.ok) {
      setMsgImport({ tipo: "error", texto: validado.error });
      return;
    }

    const payload = validado.data;
    setProgreso({ actual: 0, total: payload.convenios.length, nombre: "Iniciando lote…" });

    const resLote = await iniciarLoteArancelesAction({
      archivoNombre: file.name,
      fechaCorte: payload.metadata.fecha_corte,
      resumen: payload.metadata,
      pendientes: payload.pendientes_bienestar_pensando ?? [],
      sinAranceles: payload.sin_aranceles ?? [],
      excluidos: payload.excluidos ?? [],
    });

    if (!resLote.ok) {
      setProgreso(null);
      setMsgImport({ tipo: "error", texto: resLote.error });
      return;
    }

    let totalItemsSubidos = 0;
    const erroresConv: string[] = [];

    for (let i = 0; i < payload.convenios.length; i++) {
      const conv = payload.convenios[i];
      setProgreso({ actual: i + 1, total: payload.convenios.length, nombre: conv.nombre });

      // Partir ítems de cada vigencia para que cada Server Action quede muy por debajo de 1 MB
      const vigenciasVacias = conv.vigencias.map((v) => ({
        periodo: v.periodo,
        archivo_origen: v.archivo_origen,
        ruta_drive: v.ruta_drive ?? null,
        tipo_origen: v.tipo_origen,
        es_arrastre_previo_sep: Boolean(v.es_arrastre_previo_sep),
        revision_manual: Boolean(v.revision_manual),
        notas: v.notas ?? null,
        items: [] as typeof v.items,
      }));

      const resConv = await importarConvenioArancelesAction(resLote.loteId, {
        nombre: conv.nombre,
        region: conv.region.toUpperCase() as RegionArancel,
        origen_drive_carpeta: conv.origen_drive_carpeta ?? null,
        alertas: conv.alertas ?? [],
        notas: conv.notas ?? null,
        vigencias: vigenciasVacias,
      });

      if (!resConv.ok) {
        erroresConv.push(`${conv.nombre}: ${resConv.error}`);
        continue;
      }

      for (const vig of conv.vigencias) {
        const chunks = partirEnLotes(vig.items, CHUNK_SIZE);
        for (const chunk of chunks) {
          const resChunk = await anexarItemsArancelesAction({
            convenioId: resConv.convenioId,
            periodo: vig.periodo,
            tipoOrigen: vig.tipo_origen,
            items: chunk,
          });
          if (!resChunk.ok) {
            erroresConv.push(`${conv.nombre} (${vig.periodo}): ${resChunk.error}`);
          } else {
            totalItemsSubidos += resChunk.agregados;
          }
        }
      }
    }

    await finalizarImportacionArancelesAction();
    setProgreso(null);

    if (erroresConv.length > 0) {
      setMsgImport({
        tipo: "error",
        texto: `Se importaron ${totalItemsSubidos.toLocaleString("es-AR")} prácticas, pero hubo ${erroresConv.length} errores (ej: ${erroresConv[0]}).`,
      });
    } else {
      setMsgImport({
        tipo: "ok",
        texto: `${TEXTOS.importar.exito} (${payload.convenios.length} convenios, ${totalItemsSubidos.toLocaleString("es-AR")} prácticas).`,
      });
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const totalPaginas = resultado ? Math.max(1, Math.ceil(resultado.total / resultado.por_pagina)) : 1;
  const etiquetaPeriodoConsultado =
    TEXTOS.periodos.find((p) => p.valor === periodo)?.etiqueta ?? "Último disponible";

  return (
    <div className="space-y-5">
      {/* Barra superior de estado */}
      <div className="panel flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          {ultimoLote ? (
            <>
              <span className="inline-flex items-center gap-2 font-semibold text-oscuro">
                <span className="rounded-[11px] bg-chip-verde-fondo px-2.5 py-0.5 text-xs font-semibold text-chip-verde-texto">
                  Corte Drive: {formatearFechaAr(ultimoLote.fechaCorte)}
                </span>
              </span>
              <span className="text-gris">
                <strong className="text-oscuro">{convenios.length}</strong> convenios ·{" "}
                <strong className="text-oscuro">{totalItemsCargados.toLocaleString("es-AR")}</strong> prácticas
              </span>
              <span className="text-xs text-gris">
                Cargado por {ultimoLote.importadoPorNombre}
              </span>
            </>
          ) : (
            <span className="text-gris">{TEXTOS.vacios.sinLote}</span>
          )}
        </div>

        {esAdmin && (
          <button
            type="button"
            className="boton-sec"
            onClick={() => setMostrarImportador((prev) => !prev)}
          >
            {mostrarImportador ? TEXTOS.importar.cerrar : TEXTOS.importar.abrir}
          </button>
        )}
      </div>

      {/* Panel de importación (solo admins) */}
      {esAdmin && mostrarImportador && (
        <section className="panel space-y-3" aria-label={TEXTOS.importar.titulo}>
          <h3 className="text-base font-semibold text-oscuro">{TEXTOS.importar.titulo}</h3>
          <p className="text-sm text-gris">{TEXTOS.importar.ayuda}</p>
          <form onSubmit={manejarImportacion} className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              disabled={progreso !== null}
              className="text-sm text-tinta file:mr-3 file:rounded-[8px] file:border file:border-linea file:bg-superficie-2 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-oscuro"
            />
            <button
              type="submit"
              disabled={progreso !== null}
              className="boton"
            >
              {progreso ? TEXTOS.importar.importando : TEXTOS.importar.botonSubir}
            </button>
          </form>

          {progreso && (
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-gris">
                <span>
                  {progreso.actual} / {progreso.total} · {progreso.nombre}
                </span>
                <span>{Math.round((progreso.actual / Math.max(1, progreso.total)) * 100)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-tinte-neutro">
                <div
                  className="h-full bg-bordo transition-[width] duration-200"
                  style={{ width: `${Math.round((progreso.actual / Math.max(1, progreso.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {msgImport && (
            <p
              role={msgImport.tipo === "error" ? "alert" : "status"}
              className={`aviso ${msgImport.tipo === "error" ? "aviso-error" : "aviso-ok"}`}
            >
              {msgImport.texto}
            </p>
          )}
        </section>
      )}

      {/* Filtros principales */}
      {convenios.length === 0 ? (
        <div className="panel text-sm text-gris">
          {esAdmin ? TEXTOS.vacios.sinLoteAdmin : TEXTOS.vacios.sinLote}
        </div>
      ) : (
        <section className="panel space-y-4">
          <div className="grid gap-4 md:grid-cols-12">
            {/* Región */}
            <div className="md:col-span-3">
              <label htmlFor="ar-region" className="mb-1 block text-xs font-semibold text-gris">
                {TEXTOS.filtros.region}
              </label>
              <select
                id="ar-region"
                value={region}
                onChange={(e) => {
                  const next = e.target.value;
                  setRegion(next);
                  setConvenioId(null);
                  setBusquedaConv("");
                  if (texto.trim().length >= 2) {
                    ejecutarBusqueda({ region: next, convenioId: null, pagina: 1 });
                  } else {
                    setResultado(null);
                  }
                }}
                className="h-10 w-full rounded-[8px] border border-linea bg-superficie px-3 text-sm text-tinta"
              >
                <option value="TODAS">{TEXTOS.regiones.TODAS}</option>
                <option value="AMBA">{TEXTOS.regiones.AMBA}</option>
                <option value="CORDOBA">{TEXTOS.regiones.CORDOBA}</option>
                <option value="MENDOZA">{TEXTOS.regiones.MENDOZA}</option>
              </select>
            </div>

            {/* Prestador / Convenio (combobox buscable por nombre) */}
            <div className="relative md:col-span-9">
              <label htmlFor="ar-convenio" className="mb-1 block text-xs font-semibold text-gris">
                {TEXTOS.filtros.prestador} ({conveniosFiltrados.length})
              </label>
              <div className="relative">
                <input
                  ref={convInputRef}
                  id="ar-convenio"
                  type="text"
                  role="combobox"
                  aria-expanded={menuConvAbierto}
                  aria-controls="ar-convenio-lista"
                  aria-autocomplete="list"
                  autoComplete="off"
                  value={busquedaConv}
                  placeholder="Escribí el nombre del prestador (ej. salvador, maternos) o dejalo vacío para buscar en todos…"
                  onFocus={() => setMenuConvAbierto(true)}
                  onBlur={() => {
                    setMenuConvAbierto(false);
                    setIndiceConvActivo(-1);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBusquedaConv(val);
                    setMenuConvAbierto(true);
                    setIndiceConvActivo(-1);
                    if (convenioId !== null) {
                      setConvenioId(null);
                    }
                    if (!val.trim() && texto.trim().length < 2) {
                      setResultado(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    const totalOpciones = conveniosFiltrados.length + 1; // +1 por "Todos"
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setMenuConvAbierto(true);
                      setIndiceConvActivo((prev) => (prev + 1) % totalOpciones);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setMenuConvAbierto(true);
                      setIndiceConvActivo((prev) => (prev <= 0 ? totalOpciones - 1 : prev - 1));
                    } else if (e.key === "Enter" && menuConvAbierto) {
                      if (indiceConvActivo === 0) {
                        e.preventDefault();
                        seleccionarConvenio(null);
                      } else if (indiceConvActivo > 0 && conveniosFiltrados[indiceConvActivo - 1]) {
                        e.preventDefault();
                        seleccionarConvenio(conveniosFiltrados[indiceConvActivo - 1]);
                      } else if (conveniosFiltrados.length === 1) {
                        e.preventDefault();
                        seleccionarConvenio(conveniosFiltrados[0]);
                      }
                    } else if (e.key === "Escape") {
                      setMenuConvAbierto(false);
                      setIndiceConvActivo(-1);
                    }
                  }}
                  className="h-10 w-full rounded-[8px] border border-linea bg-superficie pl-3 pr-9 text-sm text-tinta"
                />
                {(busquedaConv || convenioId !== null) && (
                  <button
                    type="button"
                    aria-label="Limpiar prestador seleccionado"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      seleccionarConvenio(null);
                      convInputRef.current?.focus();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full px-1.5 py-0.5 text-base leading-none text-gris hover:bg-tinte-neutro hover:text-oscuro"
                  >
                    ×
                  </button>
                )}

                {menuConvAbierto && (
                  <ul
                    id="ar-convenio-lista"
                    role="listbox"
                    className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-72 overflow-y-auto rounded-[10px] border border-linea bg-superficie py-1 shadow-lg"
                  >
                    <li
                      role="option"
                      aria-selected={convenioId === null}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        seleccionarConvenio(null);
                      }}
                      className={`cursor-pointer px-3 py-2 text-sm ${
                        indiceConvActivo === 0
                          ? "bg-rosa-suave font-semibold text-bordo"
                          : convenioId === null
                          ? "bg-superficie-2 font-semibold text-oscuro"
                          : "text-gris hover:bg-superficie-2"
                      }`}
                    >
                      {TEXTOS.filtros.todosLosConvenios}
                    </li>
                    {conveniosFiltrados.length === 0 ? (
                      <li className="px-3 py-2 text-sm text-gris">
                        Sin prestadores que coincidan con “{busquedaConv}”.
                      </li>
                    ) : (
                      conveniosFiltrados.map((c, idx) => {
                        const seleccionado = convenioId === c.id;
                        const resaltado = indiceConvActivo === idx + 1;
                        return (
                          <li
                            key={c.id}
                            role="option"
                            aria-selected={seleccionado}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              seleccionarConvenio(c);
                            }}
                            className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                              resaltado
                                ? "bg-rosa-suave text-bordo"
                                : seleccionado
                                ? "bg-chip-verde-fondo/60 text-oscuro"
                                : "text-tinta hover:bg-superficie-2"
                            }`}
                          >
                            <span className="font-medium">
                              {c.nombre}{" "}
                              <span className="text-xs font-normal text-gris">· {c.region}</span>
                            </span>
                            <span className="shrink-0 text-xs text-gris tabular-nums">
                              {c.vigencias.length} {c.vigencias.length === 1 ? "período" : "períodos"}
                            </span>
                          </li>
                        );
                      })
                    )}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Botones de período */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-gris">{TEXTOS.filtros.periodo}</span>
            <div className="flex flex-wrap gap-2">
              {TEXTOS.periodos.map((p) => {
                const activo = periodo === p.valor;
                return (
                  <button
                    key={p.valor || "ultimo"}
                    type="button"
                    onClick={() => {
                      setPeriodo(p.valor);
                      if (convenioId || texto.trim().length >= 2) {
                        ejecutarBusqueda({ periodo: p.valor, pagina: 1 });
                      }
                    }}
                    className={`rounded-[11px] border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                      activo
                        ? "border-bordo bg-bordo text-superficie"
                        : "border-linea bg-superficie text-oscuro hover:bg-rosa-suave"
                    }`}
                  >
                    {p.etiqueta}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Buscador por código / práctica */}
          <form onSubmit={onSubmitBusqueda} className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={TEXTOS.filtros.buscarPlaceholder}
              className="h-10 min-w-[240px] flex-1 rounded-[8px] border border-linea bg-superficie px-3 text-sm text-tinta"
            />
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-tinta">
              <input
                type="checkbox"
                checked={soloSinCodigo}
                onChange={(e) => {
                  const next = e.target.checked;
                  setSoloSinCodigo(next);
                  if (convenioId || texto.trim().length >= 2) {
                    ejecutarBusqueda({ soloSinCodigo: next, pagina: 1 });
                  }
                }}
                className="h-4 w-4 accent-bordo"
              />
              {TEXTOS.filtros.soloSinCodigo}
            </label>
            <button type="submit" disabled={buscando} className="boton">
              {buscando ? "Buscando…" : TEXTOS.filtros.buscarBoton}
            </button>
            <button type="button" onClick={limpiarFiltros} className="boton-sec">
              {TEXTOS.filtros.limpiar}
            </button>
          </form>
        </section>
      )}

      {/* Errores de búsqueda */}
      {errorBusqueda && (
        <p role="alert" className="aviso aviso-error">
          {errorBusqueda}
        </p>
      )}

      {/* Avisos de vigencia / arrastre cuando hay convenio elegido */}
      {convenioSeleccionado && resultado && (
        <div className="space-y-2">
          {resultado.vigencias_aplicadas.length === 0 ? (
            <p className="aviso aviso-atencion">
              {TEXTOS.vacios.sinVigenciaAnterior}{" "}
              {resultado.vigencias_disponibles.length > 0 && (
                <>
                  Períodos disponibles:{" "}
                  <strong>{resultado.vigencias_disponibles.map((p) => formatearPeriodo(p)).join(", ")}</strong>.
                </>
              )}
            </p>
          ) : (
            <>
              {resultado.es_arrastre && (
                <div className="aviso aviso-atencion">
                  <strong>Vigencia por arrastre:</strong> {convenioSeleccionado.nombre} no tiene archivo de{" "}
                  <strong>{etiquetaPeriodoConsultado}</strong>. Mostrando último disponible:{" "}
                  {resultado.vigencias_aplicadas.map((v, idx) => (
                    <span key={v.id}>
                      {idx > 0 ? " + " : ""}
                      <strong>{formatearPeriodo(v.periodo)}</strong> ({TEXTOS.origenEtiqueta[v.tipo_origen]}:{" "}
                      <span className="break-all">{v.archivo_origen}</span>)
                    </span>
                  ))}
                  .
                </div>
              )}

              {!resultado.es_arrastre && (
                <div className="aviso aviso-ok text-sm">
                  <strong>{convenioSeleccionado.nombre}</strong> — mostrando:{" "}
                  {resultado.vigencias_aplicadas.map((v, idx) => (
                    <span key={v.id}>
                      {idx > 0 ? " + " : ""}
                      <strong>{formatearPeriodo(v.periodo)}</strong> ({TEXTOS.origenEtiqueta[v.tipo_origen]}:{" "}
                      <span className="break-all">{v.archivo_origen}</span>)
                    </span>
                  ))}
                </div>
              )}

              {resultado.vigencias_aplicadas.some((v) => v.revision_manual) && (
                <p className="aviso aviso-atencion">
                  Este período incluye una <strong>nota/carta en PDF o Word</strong> sin grilla tabular. Verificá el documento original en Drive si necesitás confirmar condiciones.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Resultados */}
      {convenios.length > 0 && !resultado && !buscando && !errorBusqueda && (
        <div className="panel text-sm text-gris">{TEXTOS.vacios.elegirOEscribir}</div>
      )}

      {resultado && resultado.items.length === 0 && !buscando && (
        <div className="panel text-sm text-gris">{TEXTOS.vacios.sinResultados}</div>
      )}

      {resultado && resultado.items.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gris">
            <span>
              Mostrando <strong className="text-oscuro">{resultado.items.length}</strong> de{" "}
              <strong className="text-oscuro">{resultado.total.toLocaleString("es-AR")}</strong> prácticas
            </span>
            {totalPaginas > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagina <= 1 || buscando}
                  onClick={() => ejecutarBusqueda({ pagina: pagina - 1 })}
                  className="boton-sec h-9 px-3 text-xs"
                >
                  Anterior
                </button>
                <span className="text-xs font-semibold text-oscuro">
                  Página {pagina} de {totalPaginas}
                </span>
                <button
                  type="button"
                  disabled={pagina >= totalPaginas || buscando}
                  onClick={() => ejecutarBusqueda({ pagina: pagina + 1 })}
                  className="boton-sec h-9 px-3 text-xs"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>

          <div className="tabla-contenedor">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-linea bg-superficie-2 text-xs font-semibold text-gris">
                <tr>
                  {!convenioId && <th className="px-3 py-2.5">{TEXTOS.tabla.prestador}</th>}
                  <th className="px-3 py-2.5">{TEXTOS.tabla.codigo}</th>
                  <th className="px-3 py-2.5">{TEXTOS.tabla.descripcion}</th>
                  <th className="px-3 py-2.5 text-right">{TEXTOS.tabla.importe}</th>
                  <th className="px-3 py-2.5">{TEXTOS.tabla.vigencia}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linea-suave">
                {resultado.items.map((it) => (
                  <tr key={it.id} className="hover:bg-superficie-2/70">
                    {!convenioId && (
                      <td className="px-3 py-2.5 align-top">
                        <button
                          type="button"
                          onClick={() => {
                            const conv = convenios.find((c) => c.id === it.convenio_id) ?? null;
                            if (conv) {
                              seleccionarConvenio(conv);
                            } else {
                              setConvenioId(it.convenio_id);
                              setBusquedaConv(it.convenio_nombre);
                              ejecutarBusqueda({ convenioId: it.convenio_id, pagina: 1 });
                            }
                          }}
                          className="text-left font-semibold text-bordo underline-offset-2 hover:underline"
                        >
                          {it.convenio_nombre}
                        </button>
                        <div className="text-xs text-gris">{it.region}</div>
                      </td>
                    )}
                    <td className="px-3 py-2.5 align-top whitespace-nowrap tabular-nums">
                      {it.sin_codigo || !it.codigo ? (
                        <span className="inline-block rounded-[11px] bg-rosa px-2 py-0.5 text-xs font-semibold text-bordo">
                          {TEXTOS.tabla.sinCodigoChip}
                        </span>
                      ) : (
                        <div>
                          <span className="font-semibold text-oscuro">{it.codigo}</span>
                          {it.codigo_secundario && (
                            <div className="text-xs text-gris">alt: {it.codigo_secundario}</div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top">
                      <div className="font-medium text-tinta">{it.descripcion}</div>
                      <div className="mt-0.5 text-xs text-gris">
                        {it.solapa}
                        {it.detalle_extra ? ` · ${it.detalle_extra}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 align-top text-right whitespace-nowrap tabular-nums">
                      {it.importe !== null && it.importe !== undefined ? (
                        <div>
                          <span className="font-semibold text-oscuro">
                            {formatearMonedaAr(it.importe)}
                          </span>
                          {it.unidad && it.unidad !== "$" && (
                            <div className="text-xs text-gris">{it.unidad}</div>
                          )}
                        </div>
                      ) : it.valor_texto ? (
                        <span className="inline-block rounded-[11px] bg-tinte-neutro px-2 py-0.5 text-xs font-semibold text-oscuro">
                          {it.valor_texto}
                        </span>
                      ) : (
                        <span className="text-gris">{TEXTOS.tabla.sinImporte}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-oscuro">
                          {formatearPeriodo(it.periodo)}
                        </span>
                        <span className="rounded-[11px] bg-tinte-neutro px-2 py-0.5 text-[11px] font-semibold text-gris">
                          {TEXTOS.origenEtiqueta[it.tipo_origen]}
                        </span>
                        {it.es_arrastre && (
                          <span className="rounded-[11px] bg-rosa px-2 py-0.5 text-[11px] font-semibold text-bordo">
                            {TEXTOS.tabla.arrastreChip}
                          </span>
                        )}
                        {it.revision_manual && (
                          <span className="rounded-[11px] bg-rosa px-2 py-0.5 text-[11px] font-semibold text-bordo">
                            {TEXTOS.tabla.revisionManualChip}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 max-w-[220px] truncate text-[11px] text-gris" title={it.archivo_origen}>
                        {it.archivo_origen}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sección desplegable: No cargados en este piloto */}
      {ultimoLote && totalNoCargados > 0 && (
        <details className="panel">
          <summary className="cursor-pointer select-none text-sm font-semibold text-oscuro">
            {TEXTOS.noCargados.titulo} ({totalNoCargados})
          </summary>
          <div className="mt-4 grid gap-4 md:grid-cols-3 text-sm">
            <div>
              <h4 className="mb-2 font-semibold text-oscuro">
                {TEXTOS.noCargados.pendientesBp} ({ultimoLote.pendientes.length})
              </h4>
              <ul className="space-y-1 text-xs text-gris">
                {ultimoLote.pendientes.map((p, i) => (
                  <li key={`${p.nombre}-${i}`}>
                    <strong className="text-tinta">[{p.region}]</strong> {p.nombre}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-oscuro">
                {TEXTOS.noCargados.excluidos} ({ultimoLote.excluidos.length})
              </h4>
              <ul className="space-y-1 text-xs text-gris">
                {ultimoLote.excluidos.map((e, i) => (
                  <li key={`${e.nombre}-${i}`}>
                    <strong className="text-tinta">[{e.region}]</strong> {e.nombre} — {e.motivo}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="mb-2 font-semibold text-oscuro">
                {TEXTOS.noCargados.sinAranceles} ({ultimoLote.sinAranceles.length})
              </h4>
              <ul className="space-y-1 text-xs text-gris">
                {ultimoLote.sinAranceles.map((s, i) => (
                  <li key={`${s.nombre}-${i}`}>
                    <strong className="text-tinta">[{s.region}]</strong> {s.nombre}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
