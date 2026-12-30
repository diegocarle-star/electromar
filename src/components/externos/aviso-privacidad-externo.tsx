"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { aceptarPrivacidadExternaAccion } from "@/app/(externo)/externo/acciones";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export function AvisoPrivacidadExterno() {
  const router = useRouter();
  const [aceptado, setAceptado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  if (aceptado) return null;

  const aceptar = () => {
    if (pendiente) return;
    setError(null);
    iniciar(async () => {
      const r = await aceptarPrivacidadExternaAccion();
      if (r.error) {
        setError(r.error);
        return;
      }
      setAceptado(true);
      router.refresh();
    });
  };

  return (
    <section aria-label={TEXTOS_EXTERNOS.privacidadTitulo} className="aviso aviso-atencion mb-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-bold text-oscuro">{TEXTOS_EXTERNOS.privacidadTitulo}</h2>
          <p className="mt-1 text-sm text-tinta">{TEXTOS_EXTERNOS.privacidadCuerpo}</p>
          {error && <p className="mt-1.5 text-sm font-semibold text-error">{error}</p>}
        </div>
        <button
          type="button"
          onClick={aceptar}
          disabled={pendiente}
          className="boton min-h-11 shrink-0"
        >
          {pendiente ? "Guardando…" : TEXTOS_EXTERNOS.privacidadAceptar}
        </button>
      </div>
    </section>
  );
}
