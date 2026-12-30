"use client";

import { useEffect } from "react";
import { useRefrescoSeguro, useSesionVencida } from "@/components/sesion/use-refresco-seguro";
import { TEXTOS_SESION } from "@/lib/sesion/refresco";

// Cartel "Se cerró tu sesión". Al volver a esta pestaña se fija de nuevo: si la
// persona ya entró en otra, la pantalla se actualiza y el cartel se va.
export function AvisoSesionVencida() {
  const vencida = useSesionVencida();
  const refrescar = useRefrescoSeguro();

  useEffect(() => {
    if (!vencida) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
    };
  }, [vencida, refrescar]);

  // Arriba: abajo taparía la caja del chat. El contenedor está siempre para que el
  // lector de pantalla anuncie el cartel cuando aparece.
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-28 right-4 left-4 z-50 sm:top-20 sm:left-auto sm:w-full sm:max-w-sm"
    >
      {vencida && (
        <div className="pointer-events-auto entrada rounded-[var(--radius-grande)] border border-borde-atencion bg-superficie px-4 py-3 shadow-[var(--shadow-flota)]">
          <p className="text-[15px] font-semibold text-oscuro">{TEXTOS_SESION.vencida}</p>
          <p className="mt-0.5 text-sm">{TEXTOS_SESION.loEscrito}</p>
          <a
            href="/login"
            target="_blank"
            rel="noopener"
            className="enlace-accion mt-1 inline-block text-sm font-semibold text-bordo underline-offset-4 hover:underline"
          >
            {TEXTOS_SESION.entrar}
          </a>
        </div>
      )}
    </div>
  );
}
