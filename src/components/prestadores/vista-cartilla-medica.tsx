"use client";

import { useMemo, useState } from "react";
import {
  extraerOpcionesCartillaMedica,
  FILTROS_MEDICA_INICIALES,
  filtrarYOrdenarCartillaMedica,
  hayFiltrosMedicaActivos,
} from "@/lib/prestadores/cartilla-filtrar";
import { TEXTOS } from "@/lib/prestadores/textos";
import {
  FILTRO_SIN_RED,
  type FiltroEntidad,
  type FiltrosCartillaMedica,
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

function especialidadesUnicas(s: SedeCartilla): string[] {
  return [
    ...new Set(s.servicios.map((sv) => sv.especialidad ?? sv.rubro).filter((v): v is string => Boolean(v))),
  ].sort((a, b) => a.localeCompare(b, "es"));
}

type Props = {
  sedes: SedeCartilla[];
  cantidadAbm: number;
  puedeEditar: boolean;
  onVerFicha: (sede: SedeCartilla) => void;
  onNueva: () => void;
  onEditar: (sede: SedeCartilla) => void;
  onAbrirImportador: () => void;
  onAbrirAbm: () => void;
};

export function VistaCartillaMedica({
  sedes,
  cantidadAbm,
  puedeEditar,
  onVerFicha,
  onNueva,
  onEditar,
  onAbrirImportador,
  onAbrirAbm,
}: Props) {
  const [filtros, setFiltros] = useState<FiltrosCartillaMedica>(FILTROS_MEDICA_INICIALES);
  const [orden, setOrden] = useState<OrdenCartilla>("nombre-asc");
  const [limite, setLimite] = useState(PASO_PAGINA);

  const opciones = useMemo(
    () => extraerOpcionesCartillaMedica(sedes, filtros),
    [sedes, filtros],
  );

  const filtrados = useMemo(
    () => filtrarYOrdenarCartillaMedica(sedes, filtros, orden),
    [sedes, filtros, orden],
  );

  const visibles = filtrados.slice(0, limite);
  const faltan = Math.max(0, filtrados.length - visibles.length);
  const conFiltros = hayFiltrosMedicaActivos(filtros);

  const actualizar = <K extends keyof FiltrosCartillaMedica>(clave: K, valor: FiltrosCartillaMedica[K]) => {
    setFiltros((prev) => {
      const next = { ...prev, [clave]: valor };
      if (clave === "rubro") {
        next.tipoServicio = "todos";
        next.especialidad = "todas";
      } else if (clave === "tipoServicio") {
        next.especialidad = "todas";
      } else if (clave === "provincia") {
        next.zona = "todas";
        next.localidad = "todas";
      } else if (clave === "zona") {
        next.localidad = "todas";
      }
      return next;
    });
    setLimite(PASO_PAGINA);
  };

  const limpiar = () => {
    setFiltros(FILTROS_MEDICA_INICIALES);
    setLimite(PASO_PAGINA);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {puedeEditar && (
          <button type="button" className="boton" onClick={onNueva}>
            {TEXTOS.cartilla.nuevaSede}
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

      {sedes.length === 0 ? (
        <div className="panel space-y-2">
          <h3 className="text-base font-semibold text-oscuro">{TEXTOS.cartilla.sinDatosTitulo}</h3>
          <p className="text-[15px] text-gris">
            {puedeEditar ? TEXTOS.cartilla.sinDatosEditor : TEXTOS.cartilla.sinDatosDetalle}
          </p>
        </div>
      ) : (
        <>
          <section className="panel space-y-4" aria-label="Filtros y búsqueda de cartilla médica">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-8">
                <label htmlFor="cartilla-med-buscar" className="mb-1 block text-xs font-semibold text-gris">
                  Buscar en Cartilla médica
                </label>
                <input
                  id="cartilla-med-buscar"
                  type="search"
                  className="campo"
                  value={filtros.texto}
                  onChange={(e) => actualizar("texto", e.target.value)}
                  placeholder={TEXTOS.cartilla.buscarMedicaPlaceholder}
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="cartilla-med-orden" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.ordenLabel}
                </label>
                <select
                  id="cartilla-med-orden"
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
                <label htmlFor="cm-rubro" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.cartilla.rubroLabel}
                </label>
                <select
                  id="cm-rubro"
                  className="campo"
                  value={filtros.rubro}
                  onChange={(e) => actualizar("rubro", e.target.value)}
                >
                  <option value="todos">{TEXTOS.todos}</option>
                  {opciones.rubros.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cm-tipo" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.cartilla.tipoServicioLabel}
                </label>
                <select
                  id="cm-tipo"
                  className="campo"
                  value={filtros.tipoServicio}
                  onChange={(e) => actualizar("tipoServicio", e.target.value)}
                >
                  <option value="todos">{TEXTOS.todos}</option>
                  {opciones.tiposServicio.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cm-esp" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.cartilla.especialidadLabel}
                </label>
                <select
                  id="cm-esp"
                  className="campo"
                  value={filtros.especialidad}
                  onChange={(e) => actualizar("especialidad", e.target.value)}
                >
                  <option value="todas">{TEXTOS.todas}</option>
                  {opciones.especialidades.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cm-entidad" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.entidadLabel}
                </label>
                <select
                  id="cm-entidad"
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
                <label htmlFor="cm-prov" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.provinciaLabel}
                </label>
                <select
                  id="cm-prov"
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
                <label htmlFor="cm-zona" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.zonaLabel}
                </label>
                <select
                  id="cm-zona"
                  className="campo"
                  value={filtros.zona}
                  onChange={(e) => actualizar("zona", e.target.value)}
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
                <label htmlFor="cm-loc" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.cartilla.localidadLabel}
                </label>
                <select
                  id="cm-loc"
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
                <label htmlFor="cm-red" className="mb-1 block text-xs font-semibold text-gris">
                  {TEXTOS.redLabel}
                </label>
                <select
                  id="cm-red"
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
                {TEXTOS.cartilla.mostrandoMedica(filtrados.length, sedes.length)}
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
              <p className="text-[15px] text-gris">{TEXTOS.cartilla.sinResultadosMedica}</p>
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
              {/* Tabla escritorio */}
              <div className="tabla-contenedor hidden md:block">
                <table className="w-full min-w-[820px] border-collapse text-left">
                  <thead>
                    <tr>
                      <th scope="col">Razón social / Sede</th>
                      <th scope="col">CUIT</th>
                      <th scope="col">Entidad</th>
                      <th scope="col">Red</th>
                      <th scope="col">Especialidades</th>
                      <th scope="col" className="text-right">
                        Acciones
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map((s) => {
                      const esp = especialidadesUnicas(s);
                      return (
                        <tr key={s.id} className="cursor-pointer" onClick={() => onVerFicha(s)}>
                          <td className="max-w-[280px]">
                            <div className="font-semibold text-oscuro">{s.razonSocial}</div>
                            <div className="text-xs text-gris">
                              {[s.direccion, s.localidad, s.provincia].filter(Boolean).join(" · ") || "Sin dirección"}
                            </div>
                          </td>
                          <td className="whitespace-nowrap text-sm text-tinta">
                            <div>{s.cuit ?? <span className="text-gris">—</span>}</div>
                            {s.cuitOrigen === "red" && (
                              <span className="text-xs font-medium text-bordo">Heredado de red</span>
                            )}
                            {s.cuitOrigen === "manual" && (
                              <span className="text-xs font-medium text-gris">Manual</span>
                            )}
                          </td>
                          <td>
                            <PastillasEntidad s={s} />
                          </td>
                          <td className="text-sm text-tinta">{s.red ?? <span className="text-gris">Directo</span>}</td>
                          <td className="max-w-[260px]">
                            <div className="flex flex-wrap gap-1">
                              {esp.slice(0, 3).map((e) => (
                                <span
                                  key={e}
                                  className="inline-flex items-center rounded-[10px] border border-linea bg-superficie-2 px-2 py-0.5 text-xs text-tinta"
                                >
                                  {e}
                                </span>
                              ))}
                              {esp.length > 3 && (
                                <span className="inline-flex items-center rounded-[10px] bg-tinte-neutro px-2 py-0.5 text-xs font-semibold text-gris">
                                  +{esp.length - 3}
                                </span>
                              )}
                              {esp.length === 0 && <span className="text-xs text-gris">—</span>}
                            </div>
                          </td>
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
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Tarjetas celular */}
              <ul className="space-y-3 md:hidden">
                {visibles.map((s) => {
                  const esp = especialidadesUnicas(s);
                  return (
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
                          <span>· {s.red ?? "Directo"}</span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <PastillasEntidad s={s} />
                          {esp.length > 0 && (
                            <span className="text-xs font-medium text-gris">
                              · {esp.length} {esp.length === 1 ? "especialidad" : "especialidades"}
                            </span>
                          )}
                        </div>
                      </button>
                      {puedeEditar && (
                        <div className="mt-3 border-t border-linea-suave pt-2.5 text-right">
                          <button
                            type="button"
                            className="enlace-accion text-sm font-semibold text-bordo hover:underline"
                            onClick={() => onEditar(s)}
                          >
                            {TEXTOS.cartilla.editarSede}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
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
