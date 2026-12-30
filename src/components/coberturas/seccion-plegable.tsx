"use client";

import { useState, useSyncExternalStore } from "react";
import { arrancaPlegado } from "@/lib/coberturas/plegado";

const CONSULTA_CELULAR = "(max-width: 899px)";

function suscribirse(avisar: () => void) {
  const consulta = window.matchMedia(CONSULTA_CELULAR);
  consulta.addEventListener("change", avisar);
  return () => consulta.removeEventListener("change", avisar);
}
const esCelularAhora = () => window.matchMedia(CONSULTA_CELULAR).matches;
// En el servidor no hay pantalla: se arma abierto, como en la compu.
const esCelularEnServidor = () => false;

// Grupo de una lista que se pliega con un toque, en celular y en compu, con su cantidad
// siempre a la vista. Los largos arrancan plegados en el celular (ver `arrancaPlegado`);
// una vez que la persona lo abre o lo cierra, se respeta su elección.
export function SeccionPlegable({
  id,
  titulo,
  cantidad,
  children,
}: {
  id: string;
  titulo: string;
  cantidad: number;
  children: React.ReactNode;
}) {
  const esCelular = useSyncExternalStore(suscribirse, esCelularAhora, esCelularEnServidor);
  const [elegido, setElegido] = useState<boolean | null>(null);
  const abierto = elegido ?? !arrancaPlegado({ cantidad, esCelular });

  return (
    <section aria-labelledby={id} className="mt-8">
      <h3 id={id} className="subtitulo mb-3">
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={`${id}-contenido`}
          onClick={() => setElegido(!abierto)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[var(--radius-chico)] text-left"
        >
          <span>
            {titulo} ({cantidad})
          </span>
          <span aria-hidden="true" className={`shrink-0 text-bordo transition-transform ${abierto ? "rotate-180" : ""}`}>
            ▾
          </span>
        </button>
      </h3>
      <div id={`${id}-contenido`} hidden={!abierto}>
        {children}
      </div>
    </section>
  );
}
