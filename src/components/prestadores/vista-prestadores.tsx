"use client";

import { useMemo, useState } from "react";
import { ExportarAbmModal } from "@/components/prestadores/exportar-abm";
import { ExportarAbmCartillaModal } from "@/components/prestadores/exportar-abm-cartilla";
import { FichaCartilla } from "@/components/prestadores/ficha-cartilla";
import { FichaPrestador } from "@/components/prestadores/ficha-prestador";
import { FormularioCartilla } from "@/components/prestadores/formulario-cartilla";
import { FormularioPrestador } from "@/components/prestadores/formulario-prestador";
import { ImportadorCartilla } from "@/components/prestadores/importador-cartilla";
import { ImportadorPrestadores } from "@/components/prestadores/importador-prestadores";
import { VistaCartillaMedica } from "@/components/prestadores/vista-cartilla-medica";
import { VistaFarmacias } from "@/components/prestadores/vista-farmacias";
import {
  extraerOpcionesCartillaMedica,
  extraerOpcionesFarmacias,
} from "@/lib/prestadores/cartilla-filtrar";
import {
  extraerOpcionesFiltros,
  FILTROS_INICIALES,
  filtrarYOrdenarPrestadores,
  hayFiltrosActivos,
} from "@/lib/prestadores/filtrar";
import { TEXTOS } from "@/lib/prestadores/textos";
import {
  FILTRO_SIN_RED,
  type FiltroEntidad,
  type FiltroPublica,
  type FiltrosPrestadores,
  type OrdenPrestadores,
  type Prestador,
  type RegistroAbm,
  type RegistroAbmCartilla,
  type SedeCartilla,
  type TipoCartilla,
} from "@/lib/prestadores/tipos";

type Props = {
  prestadores: Prestador[];
  registrosAbm: RegistroAbm[];
  sedesMedicas: SedeCartilla[];
  farmacias: SedeCartilla[];
  registrosAbmCartilla: RegistroAbmCartilla[];
  puedeEditar: boolean;
};

type Pestana = "relevamiento" | "cartilla" | "farmacias";

const PASO_PAGINA = 50;

function PastillasEntidad({ p }: { p: Prestador }) {
  return (
    <div className="flex flex-wrap gap-1">
      {p.tieneBienestar && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-rosa px-2 text-xs font-semibold text-bordo">
          Bienestar
        </span>
      )}
      {p.tienePensando && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-verde-suave px-2 text-xs font-semibold text-verde-texto">
          Pensando
        </span>
      )}
      {!p.tieneBienestar && !p.tienePensando && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-tinte-neutro px-2 text-xs font-semibold text-gris">
          Sin entidad
        </span>
      )}
    </div>
  );
}

export function VistaPrestadores({
  prestadores,
  registrosAbm,
  sedesMedicas,
  farmacias,
  registrosAbmCartilla,
  puedeEditar,
}: Props) {
  const [pestana, setPestana] = useState<Pestana>("relevamiento");

  // Estado Relevamiento
  const [filtros, setFiltros] = useState<FiltrosPrestadores>(FILTROS_INICIALES);
  const [orden, setOrden] = useState<OrdenPrestadores>("nombre-asc");
  const [limite, setLimite] = useState(PASO_PAGINA);
  const [seleccionado, setSeleccionado] = useState<Prestador | null>(null);
  const [importadorAbierto, setImportadorAbierto] = useState(false);
  const [abmAbierto, setAbmAbierto] = useState(false);
  const [formulario, setFormulario] = useState<{ abierto: boolean; prestador: Prestador | null }>({
    abierto: false,
    prestador: null,
  });

  // Estado Cartilla médica y Farmacias
  const [sedeSeleccionada, setSedeSeleccionada] = useState<SedeCartilla | null>(null);
  const [importadorCartillaAbierto, setImportadorCartillaAbierto] = useState(false);
  const [abmCartillaAbierto, setAbmCartillaAbierto] = useState(false);
  const [formularioCartilla, setFormularioCartilla] = useState<{
    abierto: boolean;
    tipo: TipoCartilla;
    sede: SedeCartilla | null;
  }>({
    abierto: false,
    tipo: "medica",
    sede: null,
  });

  const [avisoOk, setAvisoOk] = useState("");

  const todasSedes = useMemo(() => [...sedesMedicas, ...farmacias], [sedesMedicas, farmacias]);
  const opciones = useMemo(() => extraerOpcionesFiltros(prestadores), [prestadores]);
  const opcionesMedica = useMemo(() => extraerOpcionesCartillaMedica(sedesMedicas), [sedesMedicas]);
  const opcionesFarmacia = useMemo(() => extraerOpcionesFarmacias(farmacias), [farmacias]);

  const cantidadConservados = useMemo(
    () => prestadores.filter((p) => p.origen === "manual" || p.editadoManualmente).length,
    [prestadores],
  );
  const cantidadConservadosCartilla = useMemo(
    () => todasSedes.filter((s) => s.origen === "manual" || s.editadoManualmente).length,
    [todasSedes],
  );

  const filtrados = useMemo(
    () => filtrarYOrdenarPrestadores(prestadores, filtros, orden),
    [prestadores, filtros, orden],
  );

  const visibles = filtrados.slice(0, limite);
  const faltan = Math.max(0, filtrados.length - visibles.length);
  const conFiltros = hayFiltrosActivos(filtros);

  const actualizarFiltro = <K extends keyof FiltrosPrestadores>(clave: K, valor: FiltrosPrestadores[K]) => {
    setFiltros((prev) => ({ ...prev, [clave]: valor }));
    setLimite(PASO_PAGINA);
  };

  const limpiar = () => {
    setFiltros(FILTROS_INICIALES);
    setLimite(PASO_PAGINA);
  };

  const alternarOrdenNombre = () => {
    setOrden((prev) => (prev === "nombre-asc" ? "nombre-desc" : "nombre-asc"));
  };

  const abrirNuevo = () => {
    setAvisoOk("");
    setFormulario({ abierto: true, prestador: null });
  };

  const abrirEditar = (p: Prestador) => {
    setAvisoOk("");
    setFormulario({ abierto: true, prestador: p });
  };

  const abrirNuevaSede = (tipo: TipoCartilla) => {
    setAvisoOk("");
    setFormularioCartilla({ abierto: true, tipo, sede: null });
  };

  const abrirEditarSede = (s: SedeCartilla) => {
    setAvisoOk("");
    setFormularioCartilla({ abierto: true, tipo: s.tipo, sede: s });
  };

  const pestanas: { id: Pestana; etiqueta: string; cantidad: number }[] = [
    { id: "relevamiento", etiqueta: TEXTOS.pestanas.relevamiento, cantidad: prestadores.length },
    { id: "cartilla", etiqueta: TEXTOS.pestanas.cartilla, cantidad: sedesMedicas.length },
    { id: "farmacias", etiqueta: TEXTOS.pestanas.farmacias, cantidad: farmacias.length },
  ];

  return (
    <div className="space-y-5">
      {/* Navegación de 3 pestañas */}
      <div
        role="tablist"
        aria-label="Secciones de Prestadores"
        className="flex flex-wrap gap-1.5 rounded-[var(--radius-grande)] border border-linea-suave bg-superficie-2 p-1.5"
      >
        {pestanas.map((t) => {
          const activa = pestana === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activa}
              className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-[var(--radius-medio)] px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors sm:flex-none ${
                activa
                  ? "bg-superficie text-bordo shadow-[var(--shadow-tarjeta)]"
                  : "text-gris hover:text-oscuro"
              }`}
              onClick={() => {
                setAvisoOk("");
                setPestana(t.id);
              }}
            >
              <span>{t.etiqueta}</span>
              <span
                className={`inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[10px] px-1.5 text-xs ${
                  activa ? "bg-rosa text-bordo" : "bg-tinte-neutro text-gris"
                }`}
              >
                {t.cantidad}
              </span>
            </button>
          );
        })}
      </div>

      {avisoOk && (
        <p role="status" className="aviso aviso-ok font-medium text-ok">
          {avisoOk}
        </p>
      )}

      {/* Pestaña 1: Relevamiento */}
      {pestana === "relevamiento" && (
        <div role="tabpanel" aria-label={TEXTOS.pestanas.relevamiento} className="space-y-5">
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {puedeEditar && (
              <button type="button" className="boton" onClick={abrirNuevo}>
                {TEXTOS.nuevo.botonAbrir}
              </button>
            )}
            <button type="button" className="boton-sec" onClick={() => setAbmAbierto(true)}>
              {registrosAbm.length > 0 ? `${TEXTOS.abm.botonAbrir} (${registrosAbm.length})` : TEXTOS.abm.botonAbrir}
            </button>
            {puedeEditar && (
              <button
                type="button"
                className="boton-sec"
                onClick={() => {
                  setAvisoOk("");
                  setImportadorAbierto(true);
                }}
              >
                {TEXTOS.importar.botonAbrir}
              </button>
            )}
          </div>

          {prestadores.length === 0 ? (
            <div className="panel space-y-2">
              <h3 className="text-base font-semibold text-oscuro">{TEXTOS.sinDatosTitulo}</h3>
              <p className="text-[15px] text-gris">{puedeEditar ? TEXTOS.sinDatosAdmin : TEXTOS.sinDatosDetalle}</p>
            </div>
          ) : (
            <>
              <section className="panel space-y-4" aria-label="Filtros y búsqueda de prestadores">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                  <div className="md:col-span-8">
                    <label htmlFor="prestadores-buscar" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.buscarLabel}
                    </label>
                    <input
                      id="prestadores-buscar"
                      type="search"
                      className="campo"
                      value={filtros.texto}
                      onChange={(e) => actualizarFiltro("texto", e.target.value)}
                      placeholder={TEXTOS.buscarPlaceholder}
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label htmlFor="prestadores-orden" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.ordenLabel}
                    </label>
                    <select
                      id="prestadores-orden"
                      className="campo"
                      value={orden}
                      onChange={(e) => setOrden(e.target.value as OrdenPrestadores)}
                    >
                      {(Object.entries(TEXTOS.ordenes) as [OrdenPrestadores, string][]).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <div>
                    <label htmlFor="prestadores-entidad" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.entidadLabel}
                    </label>
                    <select
                      id="prestadores-entidad"
                      className="campo"
                      value={filtros.entidad}
                      onChange={(e) => actualizarFiltro("entidad", e.target.value as FiltroEntidad)}
                    >
                      {(Object.entries(TEXTOS.entidades) as [FiltroEntidad, string][]).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prestadores-red" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.redLabel}
                    </label>
                    <select
                      id="prestadores-red"
                      className="campo"
                      value={filtros.red}
                      onChange={(e) => actualizarFiltro("red", e.target.value)}
                    >
                      <option value="todas">{TEXTOS.todas}</option>
                      {opciones.haySinRed && <option value={FILTRO_SIN_RED}>{TEXTOS.sinRed}</option>}
                      {opciones.redes.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prestadores-provincia" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.provinciaLabel}
                    </label>
                    <select
                      id="prestadores-provincia"
                      className="campo"
                      value={filtros.provincia}
                      onChange={(e) => actualizarFiltro("provincia", e.target.value)}
                    >
                      <option value="todas">{TEXTOS.todas}</option>
                      {opciones.provincias.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prestadores-zona" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.zonaLabel}
                    </label>
                    <select
                      id="prestadores-zona"
                      className="campo"
                      value={filtros.zona}
                      onChange={(e) => actualizarFiltro("zona", e.target.value)}
                    >
                      <option value="todas">{TEXTOS.todas}</option>
                      {opciones.zonas.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prestadores-plazo" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.plazoLabel}
                    </label>
                    <select
                      id="prestadores-plazo"
                      className="campo"
                      value={filtros.plazo}
                      onChange={(e) => actualizarFiltro("plazo", e.target.value)}
                    >
                      <option value="todos">{TEXTOS.todos}</option>
                      {opciones.plazos.map((pl) => (
                        <option key={pl} value={pl}>
                          {pl} días
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prestadores-publica" className="mb-1 block text-xs font-semibold text-gris">
                      {TEXTOS.publicaLabel}
                    </label>
                    <select
                      id="prestadores-publica"
                      className="campo"
                      value={filtros.publica}
                      onChange={(e) => actualizarFiltro("publica", e.target.value as FiltroPublica)}
                    >
                      {(Object.entries(TEXTOS.publicaOpciones) as [FiltroPublica, string][]).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linea-suave pt-3">
                  <p className="text-sm font-medium text-gris" aria-live="polite">
                    {TEXTOS.mostrando(filtrados.length, prestadores.length)}
                  </p>
                  {conFiltros && (
                    <button
                      type="button"
                      className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                      onClick={limpiar}
                    >
                      {TEXTOS.limpiarFiltros}
                    </button>
                  )}
                </div>
              </section>

              {filtrados.length === 0 ? (
                <div className="panel space-y-3 text-center">
                  <p className="text-[15px] text-gris">{TEXTOS.sinResultados}</p>
                  {conFiltros && (
                    <div>
                      <button type="button" className="boton-sec" onClick={limpiar}>
                        {TEXTOS.limpiarFiltros}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="tabla-contenedor hidden md:block">
                    <table className="w-full min-w-[780px] border-collapse text-left">
                      <thead>
                        <tr>
                          <th scope="col">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 font-semibold text-gris hover:text-bordo"
                              onClick={alternarOrdenNombre}
                            >
                              Prestador {orden === "nombre-asc" ? "↑" : orden === "nombre-desc" ? "↓" : ""}
                            </button>
                          </th>
                          <th scope="col">CUIT</th>
                          <th scope="col">Entidad</th>
                          <th scope="col">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 font-semibold text-gris hover:text-bordo"
                              onClick={() => setOrden("red")}
                            >
                              Red {orden === "red" ? "↑" : ""}
                            </button>
                          </th>
                          <th scope="col">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 font-semibold text-gris hover:text-bordo"
                              onClick={() => setOrden("provincia")}
                            >
                              Provincia / Zona {orden === "provincia" ? "↑" : ""}
                            </button>
                          </th>
                          <th scope="col">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 font-semibold text-gris hover:text-bordo"
                              onClick={() => setOrden("plazo")}
                            >
                              Plazo {orden === "plazo" ? "↑" : ""}
                            </button>
                          </th>
                          <th scope="col" className="text-right">
                            Acciones
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibles.map((p) => (
                          <tr key={p.id} className="cursor-pointer" onClick={() => setSeleccionado(p)}>
                            <td className="max-w-[280px]">
                              <div className="font-semibold text-oscuro">{p.nombre}</div>
                              {p.localidad && <div className="text-xs text-gris">{p.localidad}</div>}
                              {!p.publicaEnCartilla && (
                                <span className="mt-1 inline-flex h-[20px] items-center rounded-[10px] bg-tinte-neutro px-2 text-[11px] font-semibold text-bordo">
                                  {TEXTOS.noPublicaBadge}
                                </span>
                              )}
                              {p.observaciones && (
                                <div className="mt-0.5 text-xs font-semibold text-bordo">{p.observaciones}</div>
                              )}
                            </td>
                            <td className="whitespace-nowrap text-sm text-tinta">
                              {p.cuit ?? <span className="text-gris">—</span>}
                            </td>
                            <td>
                              <PastillasEntidad p={p} />
                            </td>
                            <td className="text-sm text-tinta">{p.red ?? <span className="text-gris">Directo</span>}</td>
                            <td className="text-sm text-tinta">
                              <div>{p.provincia ?? "—"}</div>
                              {p.zona && <div className="text-xs text-gris">{p.zona}</div>}
                            </td>
                            <td className="whitespace-nowrap text-sm text-tinta">
                              {p.plazoPago ? `${p.plazoPago} días` : <span className="text-gris">—</span>}
                            </td>
                            <td className="whitespace-nowrap text-right">
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSeleccionado(p);
                                  }}
                                >
                                  {TEXTOS.verFicha}
                                </button>
                                {puedeEditar && (
                                  <button
                                    type="button"
                                    className="enlace-accion text-sm font-semibold text-oscuro hover:text-bordo hover:underline"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      abrirEditar(p);
                                    }}
                                  >
                                    {TEXTOS.editar}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <ul className="space-y-3 md:hidden">
                    {visibles.map((p) => (
                      <li
                        key={p.id}
                        className="rounded-[var(--radius-grande)] border border-linea-suave bg-superficie p-4 shadow-[var(--shadow-tarjeta)]"
                      >
                        <button type="button" className="w-full text-left" onClick={() => setSeleccionado(p)}>
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-oscuro">{p.nombre}</span>
                            <span className="shrink-0 text-xs font-semibold text-bordo">{TEXTOS.verFicha} →</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gris">
                            <span>{p.cuit ?? TEXTOS.sinCuit}</span>
                            <span>· {p.red ?? "Directo"}</span>
                            {p.provincia && <span>· {p.provincia}</span>}
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <PastillasEntidad p={p} />
                              {!p.publicaEnCartilla && (
                                <span className="inline-flex h-[22px] items-center rounded-[11px] bg-tinte-neutro px-2 text-xs font-semibold text-bordo">
                                  No publica
                                </span>
                              )}
                            </div>
                            {p.plazoPago && <span className="text-xs font-medium text-gris">Plazo: {p.plazoPago} días</span>}
                          </div>
                          {p.observaciones && <p className="mt-2 text-xs font-semibold text-bordo">{p.observaciones}</p>}
                        </button>
                        {puedeEditar && (
                          <div className="mt-3 border-t border-linea-suave pt-2.5 text-right">
                            <button
                              type="button"
                              className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                              onClick={() => abrirEditar(p)}
                            >
                              {TEXTOS.editar} datos y observaciones
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>

                  {faltan > 0 && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        className="boton-sec"
                        onClick={() => setLimite((prev) => prev + PASO_PAGINA)}
                      >
                        {TEXTOS.mostrarMas(faltan)}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Pestaña 2: Cartilla médica */}
      {pestana === "cartilla" && (
        <div role="tabpanel" aria-label={TEXTOS.pestanas.cartilla}>
          <VistaCartillaMedica
            sedes={sedesMedicas}
            cantidadAbm={registrosAbmCartilla.length}
            puedeEditar={puedeEditar}
            onVerFicha={(s) => setSedeSeleccionada(s)}
            onNueva={() => abrirNuevaSede("medica")}
            onEditar={abrirEditarSede}
            onAbrirImportador={() => {
              setAvisoOk("");
              setImportadorCartillaAbierto(true);
            }}
            onAbrirAbm={() => setAbmCartillaAbierto(true)}
          />
        </div>
      )}

      {/* Pestaña 3: Farmacias */}
      {pestana === "farmacias" && (
        <div role="tabpanel" aria-label={TEXTOS.pestanas.farmacias}>
          <VistaFarmacias
            farmacias={farmacias}
            cantidadAbm={registrosAbmCartilla.length}
            puedeEditar={puedeEditar}
            onVerFicha={(s) => setSedeSeleccionada(s)}
            onNueva={() => abrirNuevaSede("farmacia")}
            onEditar={abrirEditarSede}
            onAbrirImportador={() => {
              setAvisoOk("");
              setImportadorCartillaAbierto(true);
            }}
            onAbrirAbm={() => setAbmCartillaAbierto(true)}
          />
        </div>
      )}

      {/* Fichas modales cruzadas */}
      <FichaPrestador
        prestador={seleccionado}
        sedesCartilla={todasSedes}
        puedeEditar={puedeEditar}
        onCerrar={() => setSeleccionado(null)}
        onEditar={abrirEditar}
        onAbrirSede={(s) => {
          setSeleccionado(null);
          setSedeSeleccionada(s);
        }}
      />

      <FichaCartilla
        sede={sedeSeleccionada}
        prestadores={prestadores}
        todasSedesMedicas={sedesMedicas}
        puedeEditar={puedeEditar}
        onCerrar={() => setSedeSeleccionada(null)}
        onEditar={abrirEditarSede}
        onAbrirPrestador={(p) => {
          setSedeSeleccionada(null);
          setSeleccionado(p);
        }}
        onAbrirSede={(s) => setSedeSeleccionada(s)}
      />

      {/* Exportadores ABM */}
      <ExportarAbmModal
        abierto={abmAbierto}
        registros={registrosAbm}
        onCerrar={() => setAbmAbierto(false)}
      />

      {abmCartillaAbierto && (
        <ExportarAbmCartillaModal
          key={pestana}
          abierto={abmCartillaAbierto}
          registros={registrosAbmCartilla}
          ambitoInicial={pestana === "farmacias" ? "farmacia" : pestana === "cartilla" ? "medica" : "TODOS"}
          onCerrar={() => setAbmCartillaAbierto(false)}
        />
      )}

      {/* Formularios e importadores (solo con edita_prestadores) */}
      {puedeEditar && (
        <>
          {formulario.abierto && (
            <FormularioPrestador
              key={formulario.prestador?.id ?? "nuevo"}
              abierto={formulario.abierto}
              prestador={formulario.prestador}
              sugerencias={opciones}
              onCerrar={() => setFormulario({ abierto: false, prestador: null })}
              onGuardado={(msg) => setAvisoOk(msg)}
            />
          )}
          <ImportadorPrestadores
            abierto={importadorAbierto}
            cantidadConservados={cantidadConservados}
            onCerrar={() => setImportadorAbierto(false)}
          />

          {formularioCartilla.abierto && (
            <FormularioCartilla
              key={`${formularioCartilla.tipo}-${formularioCartilla.sede?.id ?? "nueva"}`}
              abierto={formularioCartilla.abierto}
              tipo={formularioCartilla.tipo}
              sede={formularioCartilla.sede}
              prestadores={prestadores}
              sugerencias={
                formularioCartilla.tipo === "medica"
                  ? {
                      rubros: opcionesMedica.rubros,
                      tiposServicio: opcionesMedica.tiposServicio,
                      especialidades: opcionesMedica.especialidades,
                      redes: [...new Set([...opcionesMedica.redes, ...opciones.redes])].sort((a, b) =>
                        a.localeCompare(b, "es"),
                      ),
                      provincias: [...new Set([...opcionesMedica.provincias, ...opciones.provincias])].sort((a, b) =>
                        a.localeCompare(b, "es"),
                      ),
                      zonas: opcionesMedica.zonas,
                    }
                  : {
                      redes: [...new Set([...opcionesFarmacia.redes, ...opciones.redes])].sort((a, b) =>
                        a.localeCompare(b, "es"),
                      ),
                      provincias: [...new Set([...opcionesFarmacia.provincias, ...opciones.provincias])].sort((a, b) =>
                        a.localeCompare(b, "es"),
                      ),
                    }
              }
              onCerrar={() => setFormularioCartilla({ abierto: false, tipo: "medica", sede: null })}
              onGuardado={(msg) => setAvisoOk(msg)}
            />
          )}
          <ImportadorCartilla
            abierto={importadorCartillaAbierto}
            prestadores={prestadores}
            cantidadConservados={cantidadConservadosCartilla}
            onCerrar={() => setImportadorCartillaAbierto(false)}
          />
        </>
      )}
    </div>
  );
}
