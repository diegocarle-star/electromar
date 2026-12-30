import { useState } from "react";
import { BotonDesplegar, BotonFiltro, FilaBotonesFiltro } from "@/components/coberturas/boton-filtro";
import {
  ESTADOS_PEDIDO,
  ESTADOS_SUR_PEDIDO,
  NOMBRE_ESTADO_PEDIDO,
  NOMBRE_ESTADO_SUR,
  type EstadoPedido,
  type EstadoSurPedido,
} from "@/lib/coberturas/estados";
import { LARGO_MAXIMO_BUSQUEDA } from "@/lib/coberturas/bandeja-pedidos";
import { TEXTOS_CONTROL } from "@/lib/coberturas/control-droga-textos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import type { ConteoPedidos, FiltrosPedidos } from "@/lib/coberturas/pedidos-vista";
import { CIRCUITOS, NOMBRE_CIRCUITO, type Circuito } from "@/lib/coberturas/textos";

// Buscador, circuito, SUR y estado de la bandeja. Los contadores son del total
// real que cumple texto, circuito y SUR (los calcula la base).
export function FiltrosPedidosPanel({
  filtros,
  conteo,
  alEscribir,
  alCambiar,
}: {
  filtros: FiltrosPedidos;
  conteo: ConteoPedidos | null;
  alEscribir: (texto: string) => void;
  alCambiar: (cambio: Partial<FiltrosPedidos>) => void;
}) {
  const [masFiltros, setMasFiltros] = useState(false);
  const cantidad = (n: number | undefined) => (conteo && n !== undefined ? ` (${n})` : "");
  // Plegado, un filtro puesto seguiría actuando sin que se vea: el botón dice cuántos hay.
  const ocultosActivos = [filtros.circuito, filtros.surEstado, filtros.sinAutorizar ? "sin-autorizar" : ""].filter(Boolean).length;
  const ocultoEnCelular = masFiltros ? "" : "max-[899px]:hidden";
  return (
    <div className="panel grid gap-4 min-[900px]:grid-cols-4">
      <div className="order-1 min-[900px]:col-span-2">
        <label htmlFor="ped-buscar" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_PEDIDOS.buscar}
        </label>
        <input
          id="ped-buscar"
          type="search"
          className="campo"
          autoComplete="off"
          maxLength={LARGO_MAXIMO_BUSQUEDA}
          value={filtros.texto}
          onChange={(e) => alEscribir(e.target.value)}
        />
      </div>

      <div className="order-3 min-[900px]:hidden">
        <BotonDesplegar abierto={masFiltros} controla="ped-circuito-campo ped-sur-campo ped-sinaut-campo" alPulsar={() => setMasFiltros((v) => !v)}>
          {TEXTOS_PEDIDOS.masFiltros}
          {ocultosActivos > 0 && ` (${ocultosActivos})`}
        </BotonDesplegar>
      </div>
      <div id="ped-circuito-campo" className={`order-4 ${ocultoEnCelular}`}>
        <label htmlFor="ped-circuito" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_PEDIDOS.filtroCircuito}
        </label>
        <select
          id="ped-circuito"
          className="campo"
          value={filtros.circuito}
          onChange={(e) => alCambiar({ circuito: e.target.value as Circuito | "" })}
        >
          <option value="">{TEXTOS_PEDIDOS.todos}</option>
          {CIRCUITOS.map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CIRCUITO[c]}
            </option>
          ))}
        </select>
      </div>
      <div id="ped-sur-campo" className={`order-4 ${ocultoEnCelular}`}>
        <label htmlFor="ped-sur" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_PEDIDOS.filtroSur}
        </label>
        <select
          id="ped-sur"
          className="campo"
          value={filtros.surEstado}
          onChange={(e) => alCambiar({ surEstado: e.target.value as EstadoSurPedido | "" })}
        >
          <option value="">{TEXTOS_PEDIDOS.todos}</option>
          {ESTADOS_SUR_PEDIDO.map((x) => (
            <option key={x} value={x}>
              {NOMBRE_ESTADO_SUR[x]}
            </option>
          ))}
        </select>
      </div>

      <div id="ped-sinaut-campo" className={`order-4 min-[900px]:col-span-4 ${ocultoEnCelular}`}>
        <label htmlFor="ped-sinaut" className="flex min-h-11 items-center gap-2 text-sm">
          <input
            id="ped-sinaut"
            type="checkbox"
            className="h-4 w-4 accent-oscuro"
            checked={filtros.sinAutorizar === true}
            onChange={(e) => alCambiar({ sinAutorizar: e.target.checked })}
          />
          {TEXTOS_CONTROL.filtro}
        </label>
      </div>

      <fieldset className="order-2 min-w-0 min-[900px]:order-5 min-[900px]:col-span-4">
        <legend className="mb-2 text-sm font-semibold">{TEXTOS_PEDIDOS.filtroEstado}</legend>
        <FilaBotonesFiltro>
          <BotonFiltro activo={filtros.estado === "en_curso"} alPulsar={() => alCambiar({ estado: "en_curso" })}>
            {TEXTOS_PEDIDOS.enCurso}
            {cantidad(conteo?.en_curso)}
          </BotonFiltro>
          <BotonFiltro activo={filtros.estado === ""} alPulsar={() => alCambiar({ estado: "" })}>
            {TEXTOS_PEDIDOS.todos}
            {cantidad(conteo?.todos)}
          </BotonFiltro>
          {ESTADOS_PEDIDO.map((e: EstadoPedido) => (
            <BotonFiltro key={e} activo={filtros.estado === e} alPulsar={() => alCambiar({ estado: e })}>
              {NOMBRE_ESTADO_PEDIDO[e]}
              {cantidad(conteo?.[e])}
            </BotonFiltro>
          ))}
        </FilaBotonesFiltro>
      </fieldset>
    </div>
  );
}
