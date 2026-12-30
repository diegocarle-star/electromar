import { useState } from "react";
import { BotonDesplegar, BotonFiltro, FilaBotonesFiltro } from "@/components/coberturas/boton-filtro";
import { ENTES, ENTIDADES, entidadesDe } from "@/lib/coberturas/ente-entidad";
import type { FiltrosPadron } from "@/lib/coberturas/padron";
import {
  CIRCUITOS,
  ESTADOS_CRONICIDAD,
  NOMBRE_CIRCUITO,
  NOMBRE_ESTADO_CRONICIDAD,
  NOMBRE_PROGRAMA,
  PROGRAMAS,
  TEXTOS,
  type Circuito,
  type EstadoCronicidad,
  type Programa,
} from "@/lib/coberturas/textos";

// Al cambiar el ente del filtro se conserva la entidad elegida solo si es de ese ente.
const entidadDelFiltro = (ente: string, entidad: string): string => (ente === "" || entidadesDe(ente).includes(entidad) ? entidad : "");

// Buscador y filtros del padrón. En el celular quedan a la vista el buscador y el estado
// del formulario; programa, ente, entidad, circuito y bajas, detrás de "Más filtros".
export function FiltrosPadronPanel({
  filtros,
  conteo,
  totalConEstados,
  sinEnte,
  alCambiar,
}: {
  filtros: FiltrosPadron;
  conteo: Record<EstadoCronicidad, number>;
  totalConEstados: number;
  // Cuántos tienen entidad pero les falta el ente (el botón "Ente sin completar").
  sinEnte: number;
  alCambiar: (cambio: Partial<FiltrosPadron>) => void;
}) {
  const [masFiltros, setMasFiltros] = useState(false);
  // Plegado, un filtro puesto seguiría actuando sin que se vea: el botón dice cuántos hay.
  const ocultosActivos = [filtros.programa, filtros.ente, filtros.entidad, filtros.circuito, filtros.enteSinCompletar, filtros.verInactivos].filter(Boolean).length;
  const ocultoEnCelular = masFiltros ? "" : "max-[899px]:hidden";
  return (
    <div className="panel flex flex-col gap-4">
      <div className="order-1">
        <label htmlFor="cob-buscar" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.buscar}
        </label>
        <input
          id="cob-buscar"
          type="search"
          className="campo max-w-md"
          autoComplete="off"
          value={filtros.texto}
          onChange={(e) => alCambiar({ texto: e.target.value })}
        />
      </div>

      <div className="order-3 min-[900px]:hidden">
        <BotonDesplegar abierto={masFiltros} controla="cob-mas-filtros cob-inactivos" alPulsar={() => setMasFiltros((v) => !v)}>
          {TEXTOS.masFiltros}
          {ocultosActivos > 0 && ` (${ocultosActivos})`}
        </BotonDesplegar>
      </div>
      <div id="cob-mas-filtros" className={`order-3 min-[900px]:order-2 ${ocultoEnCelular}`}>
        <div className="grid gap-4 sm:grid-cols-2 min-[900px]:grid-cols-4">
          <div>
            <label htmlFor="cob-programa" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.filtroPrograma}
            </label>
            <select
              id="cob-programa"
              className="campo"
              value={filtros.programa}
              onChange={(e) => alCambiar({ programa: e.target.value as Programa | "" })}
            >
              <option value="">{TEXTOS.todos}</option>
              {PROGRAMAS.map((p) => (
                <option key={p} value={p}>
                  {NOMBRE_PROGRAMA[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cob-ente" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.filtroEnte}
            </label>
            <select
              id="cob-ente"
              className="campo"
              value={filtros.ente}
              onChange={(e) => alCambiar({ ente: e.target.value, entidad: entidadDelFiltro(e.target.value, filtros.entidad) })}
            >
              <option value="">{TEXTOS.todos}</option>
              {ENTES.map((ente) => (
                <option key={ente} value={ente}>
                  {ente}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cob-entidad" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.filtroEntidad}
            </label>
            <select id="cob-entidad" className="campo" value={filtros.entidad} onChange={(e) => alCambiar({ entidad: e.target.value })}>
              <option value="">{TEXTOS.todas}</option>
              {(filtros.ente === "" ? ENTIDADES : entidadesDe(filtros.ente)).map((entidad) => (
                <option key={entidad} value={entidad}>
                  {entidad}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cob-circuito" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.filtroCircuito}
            </label>
            <select
              id="cob-circuito"
              className="campo"
              value={filtros.circuito}
              onChange={(e) => alCambiar({ circuito: e.target.value as Circuito | "" })}
            >
              <option value="">{TEXTOS.todos}</option>
              {CIRCUITOS.map((c) => (
                <option key={c} value={c}>
                  {NOMBRE_CIRCUITO[c]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-3">
          <BotonFiltro activo={filtros.enteSinCompletar} alPulsar={() => alCambiar({ enteSinCompletar: !filtros.enteSinCompletar })}>
            {TEXTOS.filtroEnteSinCompletar(sinEnte)}
          </BotonFiltro>
        </div>
      </div>
      <fieldset className="order-2 min-w-0 min-[900px]:order-4">
        <legend className="mb-2 text-sm font-semibold">{TEXTOS.estadoDelFormulario}</legend>
        <FilaBotonesFiltro>
          <BotonFiltro activo={filtros.estado === ""} alPulsar={() => alCambiar({ estado: "" })}>
            {TEXTOS.todos} ({totalConEstados})
          </BotonFiltro>
          {ESTADOS_CRONICIDAD.map((e: EstadoCronicidad) => (
            <BotonFiltro key={e} activo={filtros.estado === e} alPulsar={() => alCambiar({ estado: e })}>
              {NOMBRE_ESTADO_CRONICIDAD[e]} ({conteo[e]})
            </BotonFiltro>
          ))}
        </FilaBotonesFiltro>
      </fieldset>

      <div id="cob-inactivos" className={`order-3 min-[900px]:order-5 ${ocultoEnCelular}`}>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-oscuro"
            checked={filtros.verInactivos}
            onChange={(e) => alCambiar({ verInactivos: e.target.checked })}
          />
          {TEXTOS.verInactivos}
        </label>
      </div>
    </div>
  );
}
