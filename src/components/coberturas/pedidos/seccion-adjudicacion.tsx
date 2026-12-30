"use client";

import { useState } from "react";
import { FormAcuerdoMedico } from "@/components/coberturas/pedidos/form-acuerdo-medico";
import { FormAdjudicacion } from "@/components/coberturas/pedidos/form-adjudicacion";
import { FormReparto } from "@/components/coberturas/pedidos/form-reparto";
import type { CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import { esCotizacionAdjudicable } from "@/lib/coberturas/compulsa";
import { puedeAdjudicar, type EstadoPedido } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { armarReparto } from "@/lib/coberturas/reparto";

type Modo = "cotizacion" | "reparto" | "acuerdo";
type Opcion = { valor: Modo; etiqueta: string; deshabilitada: boolean; ayudaId?: string };

export function SeccionAdjudicacion(props: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  exigeMarca: boolean;
  soloLectura: boolean;
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  autorizadoPorInicial: string | null;
  hoy: string;
}) {
  const { pedidoId, estadoPedido, exigeMarca, soloLectura, items, cotizaciones, autorizadoPorInicial, hoy } = props;
  const [modoElegido, setModo] = useState<Modo>("cotizacion");

  if (soloLectura || !puedeAdjudicar(estadoPedido) || cotizaciones.length === 0) return null;

  const hayElegibles = cotizaciones.some((c) => esCotizacionAdjudicable(c, exigeMarca));
  const reparto = armarReparto(cotizaciones, items, exigeMarca);
  // "Repartir" solo se llega eligiéndolo: un refresco que quite precios no cambia el modo
  // ni desmonta lo que se está completando.
  const modo: Modo = modoElegido === "reparto" || hayElegibles ? modoElegido : "acuerdo";
  const opcionReparto: Opcion = {
    valor: "reparto",
    etiqueta: TEXTOS_PEDIDOS.modoReparto,
    deshabilitada: !reparto.sePuedeRepartir && modo !== "reparto",
    ayudaId: reparto.sePuedeRepartir ? undefined : "adj-reparto-ayuda",
  };
  const opciones: Opcion[] = [
    {
      valor: "cotizacion",
      etiqueta: TEXTOS_PEDIDOS.modoCotizacion,
      deshabilitada: !hayElegibles,
      ayudaId: hayElegibles ? undefined : "adj-modo-ayuda",
    },
    // Con un solo medicamento no hay nada que repartir.
    ...(items.length > 1 ? [opcionReparto] : []),
    { valor: "acuerdo", etiqueta: TEXTOS_PEDIDOS.acuerdoMedico, deshabilitada: false },
  ];

  return (
    <section aria-labelledby="ped-adjudicar" className="panel space-y-4">
      <h3 id="ped-adjudicar" className="subtitulo">
        {TEXTOS_PEDIDOS.adjudicacion}
      </h3>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">{TEXTOS_PEDIDOS.modoAdjudicacion}</legend>
        <div className="flex flex-wrap gap-x-6">
          {opciones.map((o) => (
            <label key={o.valor} className={`flex min-h-11 items-center gap-2 text-sm ${o.deshabilitada ? "text-gris" : ""}`}>
              <input
                type="radio"
                name="adj-modo"
                className="h-4 w-4 accent-oscuro"
                checked={modo === o.valor}
                disabled={o.deshabilitada}
                aria-describedby={o.ayudaId}
                onChange={() => setModo(o.valor)}
              />
              {o.etiqueta}
            </label>
          ))}
        </div>
        {!hayElegibles && (
          <p id="adj-modo-ayuda" className="text-xs text-gris">
            {TEXTOS_PEDIDOS.modoCotizacionNoDisponible}
          </p>
        )}
        {items.length > 1 && !reparto.sePuedeRepartir && (
          <p id="adj-reparto-ayuda" className="text-xs text-gris">
            {TEXTOS_PEDIDOS.modoRepartoNoDisponible}
          </p>
        )}
      </fieldset>

      {modo === "cotizacion" && <FormAdjudicacion {...props} />}
      {modo === "reparto" && <FormReparto {...props} reparto={reparto} />}
      {modo === "acuerdo" && (
        // Al escribir en el acuerdo el modo queda fijo: si después entra una cotización
        // elegible, el formulario no se desmonta ni se pierde lo cargado.
        <div onChange={() => setModo("acuerdo")}>
          <FormAcuerdoMedico
            pedidoId={pedidoId}
            exigeMarca={exigeMarca}
            items={items}
            cotizaciones={cotizaciones}
            autorizadoPorInicial={autorizadoPorInicial}
            hoy={hoy}
          />
        </div>
      )}
    </section>
  );
}
