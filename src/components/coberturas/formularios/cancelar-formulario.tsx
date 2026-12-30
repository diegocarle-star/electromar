"use client";

import { useState, useTransition } from "react";
import { cancelarFormulario } from "@/app/(portal)/coberturas/formularios-acciones";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";

// Cancelar el formulario que espera al médico. Pide confirmación porque el
// médico deja de verlo.
export function CancelarFormulario({ solicitudId }: { solicitudId: number }) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const cancelar = () =>
    iniciar(async () => {
      const r = await cancelarFormulario(solicitudId);
      if (r?.error) setError(r.error);
      setConfirmando(false);
    });

  return (
    <div className="space-y-2">
      {confirmando ? (
        <div className="aviso aviso-atencion flex flex-wrap items-center gap-3">
          <span>{T.confirmarCancelar}</span>
          <button type="button" className="boton chico" onClick={cancelar} disabled={ocupado}>
            {T.siCancelar}
          </button>
          <button type="button" className="boton-sec chico" onClick={() => setConfirmando(false)} disabled={ocupado}>
            {T.noCancelar}
          </button>
        </div>
      ) : (
        <button type="button" className="boton-sec chico" onClick={() => setConfirmando(true)}>
          {T.cancelar}
        </button>
      )}
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </div>
  );
}
