"use client";

import { useSyncExternalStore } from "react";
import {
  cambiarSonidoSilenciado,
  estaSonidoSilenciado,
  suscribirPreferenciaSonido,
} from "@/lib/tareas/sonido";
import { TEXTOS } from "@/lib/tareas/textos";

// Interruptor en Mi cuenta para silenciar o reactivar el sonido de avisos
// en este navegador. Guarda la preferencia en localStorage (con respaldo en
// memoria si está bloqueado) y muestra texto además de color.
export function InterruptorSonido() {
  const silenciado = useSyncExternalStore(
    suscribirPreferenciaSonido,
    estaSonidoSilenciado,
    () => false,
  );
  const activo = !silenciado;

  return (
    <div className="panel mt-4 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-[14rem] flex-1">
        <p id="sonido-avisos-label" className="font-semibold text-oscuro">
          {TEXTOS.sonidoAvisosTitulo}
        </p>
        <p id="sonido-avisos-ayuda" className="mt-0.5 text-sm text-gris">
          {TEXTOS.sonidoAvisosBajada}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={activo}
        aria-labelledby="sonido-avisos-label"
        aria-describedby="sonido-avisos-ayuda"
        onClick={() => cambiarSonidoSilenciado(activo)}
        className="inline-flex min-h-[44px] flex-none cursor-pointer items-center gap-2.5 rounded-[var(--radius-chico)] px-1"
      >
        <span className={`text-sm font-semibold ${activo ? "text-oscuro" : "text-gris"}`}>
          {activo ? TEXTOS.sonidoActivado : TEXTOS.sonidoSilenciado}
        </span>
        <span
          aria-hidden="true"
          className={`inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ease-[var(--ease-salida)] ${
            activo ? "justify-end bg-bordo" : "justify-start bg-linea"
          }`}
        >
          <span className="h-5 w-5 rounded-full bg-superficie shadow-xs" />
        </span>
      </button>
    </div>
  );
}
