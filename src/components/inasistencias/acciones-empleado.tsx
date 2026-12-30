"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cancelarMiInasistencia } from "@/app/(portal)/mi-jornada/inasistencias/acciones";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";

// "Cancelar el aviso": solo si está avisada (nadie la resolvió todavía), con confirmación.
// El foco va a la confirmación al abrirla y vuelve al botón al cerrarla; al confirmar,
// el aviso pasa a cancelada y la página muestra el estado nuevo.
export function CancelarMiAviso({
  id,
  cancelarAccion = cancelarMiInasistencia,
  textos = T,
  idTitulo = "ina-titulo",
}: {
  id: number;
  // Permisos por horas reutiliza la confirmación con su acción y sus textos.
  cancelarAccion?: (id: number) => Promise<{ error?: string }>;
  textos?: { cancelarAviso: string; confirmarCancelar: string; siCancelar: string };
  idTitulo?: string;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const caja = useRef<HTMLDivElement>(null);
  const abridor = useRef<HTMLButtonElement>(null);
  const volvio = useRef(false);

  useEffect(() => {
    if (confirmando) caja.current?.focus();
    else if (volvio.current) abridor.current?.focus();
    volvio.current = false;
  }, [confirmando]);

  const cancelar = () =>
    iniciar(async () => {
      setError(null);
      try {
        const r = await cancelarAccion(id);
        if (r?.error) setError(r.error);
        else {
          setConfirmando(false);
          // El botón desaparece (ya no está avisada): el foco va al título del aviso.
          document.getElementById(idTitulo)?.focus();
        }
      } catch (e) {
        // Un redirect de la acción llega como excepción: ese lo maneja Next.
        unstable_rethrow(e);
        setError(T.errorEnvio);
      }
    });

  return (
    <div className="space-y-3">
      {!confirmando ? (
        <button ref={abridor} type="button" className="boton-sec min-h-11 text-error" onClick={() => setConfirmando(true)}>
          {textos.cancelarAviso}
        </button>
      ) : (
        <div ref={caja} tabIndex={-1} role="group" aria-label={textos.cancelarAviso} className="aviso aviso-atencion space-y-3">
          <p>{textos.confirmarCancelar}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="boton min-h-11" disabled={guardando} onClick={cancelar}>
              {guardando ? T.guardando : textos.siCancelar}
            </button>
            <button
              type="button"
              className="boton-sec min-h-11"
              disabled={guardando}
              onClick={() => {
                volvio.current = true;
                setConfirmando(false);
              }}
            >
              {T.noCancelar}
            </button>
          </div>
        </div>
      )}
      <div aria-live="polite">
        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
