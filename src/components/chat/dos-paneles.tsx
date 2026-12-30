import type { ReactNode } from "react";

// Esquema de mensajería: a la izquierda la lista, a la derecha la conversación.
// - Desde 1200 px (el segundo corte del marco) se ven los dos paneles.
// - Debajo de eso, uno solo: la lista, o la conversación si hay una abierta.
// Lo decide el CSS (.mensajeria en globals.css) con data-detalle. Cada ruta
// arma su propia lista y su detalle (los layouts no reciben los parámetros de
// búsqueda, y la lista tiene que repintarse con cada refresh).
export function DosPaneles({
  lista,
  detalle,
  vacio,
  etiquetaLista,
}: {
  lista: ReactNode;
  detalle: ReactNode | null; // null: no hay nada abierto
  vacio: ReactNode; // lo que va a la derecha cuando no hay nada abierto
  etiquetaLista: string;
}) {
  const hayDetalle = detalle !== null;
  return (
    <div className="mensajeria pantalla-ancha" data-detalle={hayDetalle}>
      <section className="mensajeria-lista" aria-label={etiquetaLista}>
        {lista}
      </section>
      <div className="mensajeria-detalle">{hayDetalle ? detalle : vacio}</div>
    </div>
  );
}
