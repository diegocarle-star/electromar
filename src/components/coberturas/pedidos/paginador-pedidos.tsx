import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";

// Mientras carga no se usa `disabled`: el botón perdería el foco y quien pagina con
// el teclado volvería al principio de la pantalla.
// Anterior / Siguiente con "Página X de Y". El anuncio para lectores de
// pantalla lo da la región de estado de la bandeja, no este componente.
export function PaginadorPedidos({
  pagina,
  paginas,
  ocupado,
  alIr,
}: {
  pagina: number;
  paginas: number;
  ocupado: boolean;
  alIr: (pagina: number) => void;
}) {
  if (paginas <= 1) return null;
  return (
    <nav aria-label={TEXTOS_PEDIDOS.paginacion} className="flex flex-wrap items-center justify-center gap-3">
      <button type="button" className="boton-sec" disabled={pagina <= 1} aria-disabled={ocupado} onClick={() => !ocupado && alIr(pagina - 1)}>
        {TEXTOS_PEDIDOS.paginaAnterior}
      </button>
      <span className="text-sm font-semibold tabular-nums">{TEXTOS_PEDIDOS.paginaDe(pagina, paginas)}</span>
      <button type="button" className="boton-sec" disabled={pagina >= paginas} aria-disabled={ocupado} onClick={() => !ocupado && alIr(pagina + 1)}>
        {TEXTOS_PEDIDOS.paginaSiguiente}
      </button>
    </nav>
  );
}
