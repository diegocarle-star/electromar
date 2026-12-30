"use client";

import { useState, useSyncExternalStore } from "react";
import { CLAVE_POSPONER_PUSH, DIAS_POSPONER_PUSH, TEXTOS_PUSH } from "@/lib/push/textos";
import { usePush } from "./usar-push";

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function leerPosponerHasta(): number {
  try {
    return Number(localStorage.getItem(CLAVE_POSPONER_PUSH)) || 0;
  } catch {
    return 0;
  }
}

function guardarPosponerHasta(hasta: number) {
  try {
    localStorage.setItem(CLAVE_POSPONER_PUSH, String(hasta));
  } catch {
    // Sin almacenamiento se oculta hasta recargar.
  }
}

const suscriptos = new Set<() => void>();
function suscribir(avisar: () => void) {
  suscriptos.add(avisar);
  return () => {
    suscriptos.delete(avisar);
  };
}

let ocultaEnEstaVisita = false;

function estaPospuesta(): boolean {
  return ocultaEnEstaVisita || leerPosponerHasta() > Date.now();
}

// Franja discreta al principio del inicio invitando a activar notificaciones push.
// Se muestra solo si PushManager está disponible y el permiso aún no fue otorgado.
export function FranjaPush() {
  const { montado, soporte, ocupado, error, activar } = usePush();
  const pospuesta = useSyncExternalStore(suscribir, estaPospuesta, () => true);
  const [intentoActivar, setIntentoActivar] = useState(false);

  if (!montado || pospuesta) return null;

  const mostrarBloqueoTrasIntento = intentoActivar && soporte === "bloqueado";
  if (soporte !== "disponible" && !mostrarBloqueoTrasIntento) return null;

  function ahoraNo() {
    ocultaEnEstaVisita = true;
    guardarPosponerHasta(Date.now() + DIAS_POSPONER_PUSH * MS_POR_DIA);
    suscriptos.forEach((avisar) => avisar());
  }

  function pulsarActivar() {
    setIntentoActivar(true);
    void activar();
  }

  return (
    <aside
      aria-labelledby="franja-push-titulo"
      className="mb-5 rounded-[var(--radius-medio)] border border-borde-atencion bg-rosa-suave px-4 py-3"
    >
      {mostrarBloqueoTrasIntento ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p id="franja-push-titulo" className="text-[15px] font-semibold text-oscuro">
                {TEXTOS_PUSH.bloqueadasTitulo}
              </p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-gris">
                {TEXTOS_PUSH.bloqueadasPasos.map((paso) => (
                  <li key={paso}>{paso}</li>
                ))}
              </ol>
            </div>
            <button type="button" className="boton-sec" onClick={ahoraNo}>
              {TEXTOS_PUSH.ahoraNo}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-[14rem] flex-1">
            <p id="franja-push-titulo" className="text-[15px] font-semibold text-oscuro">
              {TEXTOS_PUSH.franjaTitulo}
            </p>
            <p className="mt-0.5 text-sm text-gris">
              {TEXTOS_PUSH.franjaBajada} {TEXTOS_PUSH.explicacionPermiso}
            </p>
            {error && (
              <p role="status" className="mt-1 text-sm font-semibold text-error">
                {error}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" className="boton" disabled={ocupado} onClick={pulsarActivar}>
              {ocupado ? TEXTOS_PUSH.activando : TEXTOS_PUSH.botonActivar}
            </button>
            <button type="button" className="boton-sec" aria-label={TEXTOS_PUSH.ahoraNoAria} onClick={ahoraNo}>
              {TEXTOS_PUSH.ahoraNo}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
