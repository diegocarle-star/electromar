"use client";

import { useState, useTransition } from "react";
import { borrarLote } from "@/app/(portal)/recibos/cargar/acciones";

// Solo aparece en una carga en borrador sin archivos (por si se abrió por error).
export function BotonBorrarLote({ loteId }: { loteId: number }) {
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pendiente}
        onClick={() =>
          empezar(async () => {
            const r = await borrarLote(loteId);
            if (r?.error) setError(r.error);
          })
        }
        className="cursor-pointer text-sm font-semibold text-gris underline-offset-4 hover:underline"
      >
        {pendiente ? "Borrando…" : "Borrar esta carga vacía"}
      </button>
      {error && <p className="mt-1 text-sm font-semibold text-error">{error}</p>}
    </div>
  );
}
