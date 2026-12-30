"use client";

// Pestañas accesibles (control segmentado): flechas y Inicio/Fin mueven la
// selección, solo la activa entra con Tab. El panel lo arma quien la usa con
// `id={idPanel(idBase, valor)}` y `aria-labelledby={idPestana(idBase, valor)}`.

import { useRef, type KeyboardEvent } from "react";

export type OpcionPestana<T extends string> = { valor: T; texto: string };

export const idPestana = (idBase: string, valor: string) => `${idBase}-tab-${valor}`;
export const idPanel = (idBase: string, valor: string) => `${idBase}-panel-${valor}`;

export function Pestanas<T extends string>({
  etiqueta,
  idBase,
  opciones,
  valor,
  alCambiar,
}: {
  etiqueta: string;
  idBase: string;
  opciones: OpcionPestana<T>[];
  valor: T;
  alCambiar: (valor: T) => void;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function mover(e: KeyboardEvent<HTMLButtonElement>, indice: number) {
    const ultimo = opciones.length - 1;
    const destino =
      e.key === "ArrowRight" ? (indice >= ultimo ? 0 : indice + 1) : e.key === "ArrowLeft" ? (indice <= 0 ? ultimo : indice - 1) : e.key === "Home" ? 0 : e.key === "End" ? ultimo : null;
    if (destino === null) return;
    e.preventDefault();
    const opcion = opciones[destino];
    if (!opcion) return;
    alCambiar(opcion.valor);
    refs.current[opcion.valor]?.focus();
  }

  return (
    <div role="tablist" aria-label={etiqueta} className="segmentos">
      {opciones.map((o, indice) => (
        <button
          key={o.valor}
          ref={(el) => {
            refs.current[o.valor] = el;
          }}
          type="button"
          role="tab"
          id={idPestana(idBase, o.valor)}
          aria-selected={valor === o.valor}
          aria-controls={idPanel(idBase, o.valor)}
          tabIndex={valor === o.valor ? 0 : -1}
          className="segmento"
          onClick={() => alCambiar(o.valor)}
          onKeyDown={(e) => mover(e, indice)}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}
