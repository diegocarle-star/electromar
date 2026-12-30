// Botones de los filtros de Coberturas (padrón y pedidos). En el celular llegan a 44 px.
export function BotonFiltro({ activo, alPulsar, children }: { activo: boolean; alPulsar: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={alPulsar}
      className={`min-h-11 shrink-0 rounded-[var(--radius-chico)] border px-3 text-sm font-semibold min-[900px]:min-h-9 ${
        activo ? "border-bordo bg-rosa text-bordo" : "border-linea bg-superficie text-oscuro"
      }`}
    >
      {children}
    </button>
  );
}

// Fila de botones de estado: en el celular una sola fila que se desliza con el dedo
// (para que no ocupe media pantalla); en la compu, varias filas.
export function FilaBotonesFiltro({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 min-[900px]:mx-0 min-[900px]:flex-wrap min-[900px]:overflow-visible min-[900px]:px-0 min-[900px]:pb-0">
      {children}
    </div>
  );
}

// Botón "Más filtros" / "Ver indicadores": solo en el celular; en la compu todo se ve.
export function BotonDesplegar({
  abierto,
  controla,
  alPulsar,
  children,
}: {
  abierto: boolean;
  controla: string;
  alPulsar: () => void;
  children: React.ReactNode;
}) {
  return (
    <button type="button" aria-expanded={abierto} aria-controls={controla} onClick={alPulsar} className="boton-sec min-[900px]:hidden">
      {children}
    </button>
  );
}
