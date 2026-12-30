"use client";

import { useMemo, useState } from "react";
import {
  extraerOpcionesFarmacias,
  FILTROS_FARMACIAS_INICIALES,
  filtrarYOrdenarFarmacias,
  hayFiltrosFarmaciasActivos,
} from "@/lib/prestadores/cartilla-filtrar";
import { TEXTOS } from "@/lib/prestadores/textos";
import {
  FILTRO_SIN_RED,
  type FiltroEntidad,
  type FiltrosFarmacias,
  type OrdenCartilla,
  type SedeCartilla,
} from "@/lib/prestadores/tipos";

const PASO_PAGINA = 50;

function PastillasEntidad({ s }: { s: SedeCartilla }) {
  return (
    <div className="flex flex-wrap gap-1">
      {s.tieneBienestar && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-rosa px-2 text-xs font-semibold text-bordo">
          Bienestar
        </span>
      )}
      {s.tienePensando && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-verde-suave px-2 text-xs font-semibold text-verde-texto">
          Pensando
        </span>
      )}
      {!s.tieneBienestar && !s.tienePensando && (
        <span className="inline-flex h-[22px] items-center rounded-[11px] bg-tinte-neutro px-2 text-xs font-semibold text-gris">
          Sin entidad
        </span>
      )}
    </div>
  );
}

type Props = {
  farmacias: SedeCartilla[];
  cantidadAbm: number;
  puedeEditar: boolean;
  onVerFicha: (sede: SedeCartilla) => void;
  onNueva: () => void;
  onEditar: (sede: SedeCartilla) => void;
  onAbrirImportador: () => void;
  onAbrirAbm: () => void;
};

export function VistaFarmacias({
  farmacias,
  cantidadAbm,
  puedeEditar,
  onVerFicha,
  onNueva,
  onEditar,
  onAbrirImportador,
  onAbrirAbm,
}: Props) {
  const [filtros, setFiltros] = useState<FiltrosFarmacias>(FILTROS_FARMACIAS_INICIALES);
  const [orden, setOrden] = useState<OrdenCartilla>("nombre-asc");
  const [limite, setLimite] = useState(PASO_PAGINA);

  const opciones = useMemo(
    () => extraerOpcionesFarmacias(farmacias, filtros),
    [farmacias, filtros],
  );

  const filtrados = useMemo(
    () => filtrarYOrdenarFarmacias(farmacias, filtros, orden),
    [farmacias, filtros, orden],
  );

  const visibles = filtrados.slice(0, limite);
  const faltan = Math.max(0, filtrados.length - visibles.length);
  const conFiltros = hayFiltrosFarmaciasActivos(filtros);

  const actualizar = <K extends keyof FiltrosFarmacias>(clave: K, valor: FiltrosFarmacias[K]) => {
    setFiltros((prev) => {
      const next = { ...prev, [clave]: valor };
      if (clave === "provincia") next.localidad = "todas";
      return next;
    });
    setLimite(PASO_PAGINA);
  };

  const limpiar = () => {
    setFiltros(FILTROS_FARMACIAS_INICIALES);
    setLimite(PASO_PAGINA);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {puedeEditar && (
          <button type="button" className="boton" onClick={onNueva}>
            {TEXTOS.cartilla.nuevaFarmacia}
          </button>
        )}
        <button type="button" className="boton-sec" onClick={onAbrirAbm}>
          {cantidadAbm > 0
            ? `${TEXTOS.cartilla.abm.botonAbrir} (${cantidadAbm})`
            : TEXTOS.cartilla.abm.botonAbrir}
        </button>
        {puedeEditar && (
          <button type="button" className="boton-sec" onClick={onAbrirImportador}>
            {TEXTOS.cartilla.importar.botonAbrir}
          </button>
        )}
      </div>

      {farmacias.length === 0 ? (
        <div className="panel space-y-2">
          <h3 className="text-base font-semibold text-oscuro">{TEXTOS.cartilla.sinDatosFarmaciasTitulo}</h3>
          <p className="text-[15px] text-gris">
            {puedeEditar ? TEXTOS.cartilla.sinDatosFarmaciasEditor : TEXTOS.cartilla.sinDatosDetalle}
          </p>
        </div>
      ) : (
        <>
          <section className="panel space-y-4" aria-label="Filtros y búsqueda de farmacias">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-8">
                <label htmlFor="farmacias-buscar" className="mb-1 block text-xs font-semibold text-gris">
                  Buscar farmacia
                </label>
                <input
                  id="farmacias-buscar"
                  type="search"
                  className="campo"
                  value={filtros.texto}
                  onChange={(e) => actualizar("texto", e.target.value)}
                  placeholder={TEXTOS.cartilla.buscarFarmaciaPlaceholder}
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="farmacias-orden" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.ordenLabel}
                </label>
                <select
                  id="farmacias-orden"
                  className="campo"
                  value={orden}
                  onChange={(e) => setOrden(e.target.value as OrdenCartilla)}
                >
                  {(Object.entries(TEXTOS.cartilla.ordenes) as [OrdenCartilla, string][]).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="farm-entidad" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.entidadLabel}
                </label>
                <select
                  id="farm-entidad"
                  className="campo"
                  value={filtros.entidad}
                  onChange={(e) => actualizar("entidad", e.target.value as FiltroEntidad)}
                >
                  {(Object.entries(TEXTOS.entidades) as [FiltroEntidad, string][]).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="farm-prov" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.provinciaLabel}
                </label>
                <select
                  id="farm-prov"
                  className="campo"
                  value={filtros.provincia}
                  onChange={(e) => actualizar("provincia", e.target.value)}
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
                <label htmlFor="farm-loc" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.cartilla.localidadLabel}
                </label>
                <select
                  id="farm-loc"
                  className="campo"
                  value={filtros.localidad}
                  onChange={(e) => actualizar("localidad", e.target.value)}
                >
                  <option value="todas">{TEXTOS.todas}</option>
                  {opciones.localidades.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="farm-red" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.redLabel}
                </label>
                <select
                  id="farm-red"
                  className="campo"
                  value={filtros.red}
                  onChange={(e) => actualizar("red", e.target.value)}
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
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linea-suave pt-3">
              <p className="text-sm font-medium text-gris" aria-live="polite">
                {TEXTOS.cartilla.mostrandoFarmacias(filtrados.length, farmacias.length)}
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
              <p className="text-[15px] text-gris">{TEXTOS.cartilla.sinResultadosFarmacias}</p>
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
                      <th scope="col">Farmacia / Dirección</th>
                      <th scope="col">CUIT</th>
                      <th scope="col">Localidad / Provincia</th>
                      <th scope="col">Teléfono</th>
                      <th scope="col">Entidad</th>
                      <th scope="col">Red</th>
                      <th scope="col" className="text-right">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((s) => (
                      <tr key={s.id} className="cursor-pointer" onClick={() => onVerFicha(s)}>
                        <td className="max-w-[260px]">
                          <div className="font-semibold text-oscuro">{s.razonSocial}</div>
                          {s.direccion && <div className="text-xs text-gris">{s.direccion}</div>}
                        </td>
                        <td className="whitespace-nowrap text-sm text-tinta">
                          <div>{s.cuit ?? <span className="text-gris">—</span>}</div>
                          {s.cuitOrigen === "red" && (
                            <span className="text-xs font-medium text-bordo">Heredado de red</span>
                          )}
                        </td>
                        <td className="text-sm text-tinta">
                          <div>{s.localidad ?? "—"}</div>
                          {s.provincia && <div className="text-xs text-gris">{s.provincia}</div>}
                        </td>
                        <td className="text-sm text-tinta">{s.telefono1 ?? <span className="text-gris">—</span>}</td>
                        <td>
                          <PastillasEntidad s={s} />
                        </td>
                        <td className="text-sm text-tinta">{s.red ?? <span className="text-gris">Directo</span>}</td>
                        <td className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                              onClick={(e) => {
                                e.stopPropagation();
                                onVerFicha(s);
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
                                  onEditar(s);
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
                {visibles.map((s) => (
                  <li
                    key={s.id}
                    className="rounded-[var(--radius-grande)] border border-linea-suave bg-superficie p-4 shadow-[var(--shadow-tarjeta)]"
                  >
                    <button type="button" className="w-full text-left" onClick={() => onVerFicha(s)}>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-oscuro">{s.razonSocial}</span>
                        <span className="shrink-0 text-xs font-semibold text-bordo">{TEXTOS.verFicha} →</span>
                      </div>
                      <div className="mt-1 text-xs text-gris">
                        {[s.direccion, s.localidad, s.provincia].filter(Boolean).join(" · ") || "Sin dirección"}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm text-gris">
                        <span>
                          {s.cuit ?? TEXTOS.sinCuit}
                          {s.cuitOrigen === "red" ? " (red)" : ""}
                        </span>
                        {s.telefono1 && <span>· {s.telefono1}</span>}
                        <span>· {s.red ?? "Directo"}</span>
                      </div>
                      <div className="mt-2.5">
                        <PastillasEntidad s={s} />
                      </div>
                    </button>
                    {puedeEditar && (
                      <div className="mt-3 border-t border-linea-suave pt-2.5 text-right">
                        <button
                          type="button"
                          className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                          onClick={() => onEditar(s)}
                        >
                          {TEXTOS.cartilla.editarFarmacia}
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
  );
}
