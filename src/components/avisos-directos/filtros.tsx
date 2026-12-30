"use client";

import { useState, type ReactNode } from "react";
import { Icono } from "@/components/marco/icono";
import { filtrosPuestos, hayFiltros } from "@/lib/avisos-directos/pantalla";
import { NOMBRE_ESTADO_VISIBLE, NOMBRE_TEMA, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import { ESTADOS_VISIBLES, TEMAS_AVISO, type FiltrosAvisos } from "@/lib/avisos-directos/tipos";
import { LIMITES_AVISOS_DIRECTOS } from "@/lib/avisos-directos/validar";

const ETIQUETA = "mb-1.5 block text-sm font-semibold";

// Título de la lista, búsqueda a la vista y, detrás de un botón, los filtros.
// Elegir un filtro busca enseguida; el texto, al dejar de escribir o con Enter.
export function FiltrosAvisosDirectos({
  filtros,
  titulo,
  alElegir,
  alEscribir,
  alBuscar,
  alLimpiar,
}: {
  filtros: FiltrosAvisos;
  titulo: ReactNode;
  alElegir: (cambio: FiltrosAvisos) => void;
  alEscribir: (texto: string) => void;
  alBuscar: () => void;
  alLimpiar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const puestos = filtrosPuestos(filtros);
  const conFiltros = hayFiltros(filtros);

  return (
    <form
      role="search"
      aria-label={T.botonFiltros(conFiltros)}
      className="avd-solo-lista"
      onSubmit={(e) => {
        e.preventDefault();
        alBuscar();
      }}
    >
      <div className="avd-barra">
        {titulo}
        <div className="avd-busca">
          <Icono nombre="lupa" />
          <input
            id="avd-f-texto"
            type="search"
            className="campo"
            aria-label={T.textoAyuda}
            placeholder={T.buscar}
            maxLength={LIMITES_AVISOS_DIRECTOS.busquedaMax}
            value={filtros.texto}
            onChange={(e) => alEscribir(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button type="button" className="boton-sec min-h-11" aria-expanded={abierto} aria-controls="avd-filtros" onClick={() => setAbierto(!abierto)}>
          <Icono nombre="filtro" className="h-[18px] w-[18px]" />
          {puestos > 0 ? T.conFiltros(puestos) : T.filtros}
        </button>
      </div>

      <div id="avd-filtros" hidden={!abierto}>
        <div className="panel avd-filtros">
          <div>
            <label htmlFor="avd-f-tema" className={ETIQUETA}>
              {T.tema}
            </label>
            <select id="avd-f-tema" className="campo min-h-11" value={filtros.tema} onChange={(e) => alElegir({ tema: e.target.value as FiltrosAvisos["tema"] })}>
              <option value="">{T.todosLosTemas}</option>
              {TEMAS_AVISO.map((t) => (
                <option key={t} value={t}>
                  {NOMBRE_TEMA[t]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="avd-f-estado" className={ETIQUETA}>
              {T.estado}
            </label>
            <select id="avd-f-estado" className="campo min-h-11" value={filtros.estado} onChange={(e) => alElegir({ estado: e.target.value as FiltrosAvisos["estado"] })}>
              <option value="">{T.todosLosEstados}</option>
              {ESTADOS_VISIBLES.map((s) => (
                <option key={s} value={s}>
                  {NOMBRE_ESTADO_VISIBLE[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="avd-f-desde" className={ETIQUETA}>
              {T.desde}
            </label>
            <input id="avd-f-desde" type="date" className="campo min-h-11" value={filtros.desde} onChange={(e) => alElegir({ desde: e.target.value })} />
          </div>
          <div>
            <label htmlFor="avd-f-hasta" className={ETIQUETA}>
              {T.hasta}
            </label>
            <input id="avd-f-hasta" type="date" className="campo min-h-11" value={filtros.hasta} onChange={(e) => alElegir({ hasta: e.target.value })} />
          </div>
        </div>
      </div>
      {conFiltros && (
        <button type="button" className="boton-sec mb-3.5 min-h-11" onClick={alLimpiar}>
          {T.limpiar}
        </button>
      )}
    </form>
  );
}
