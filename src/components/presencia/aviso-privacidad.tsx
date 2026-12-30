"use client";

import { useEffect, useState } from "react";
import { createClientNavegador } from "@/lib/supabase/navegador";
import { TEXTOS } from "@/lib/presencia/textos";

// Aviso de privacidad de presencia. Banner fino, patrón `.aviso`. NO bloquea
// el uso del portal. Aceptación ÚNICA por versión (`version = 'v1'`): se
// registra con `presencia_acepta('v1')` (RPC a nombre propio; perfil_id sale
// de auth.uid()); solo reaparece si cambia el texto / versión.
//
// Lo muestra el marco en todas las pantallas del portal a quien está activo y
// todavía no lo aceptó (no se monta con la clave provisoria).
// Qué se guarda (spec SPEC_PRESENCIA.md §10 + textos): horarios de conexión, IP
// y ciudad aproximada siempre, también fuera de la jornada; el punto en el mapa
// solo en la jornada y si la persona permite la ubicación. Lo ven los
// administradores y cada uno lo suyo. Sin screenshots ni seguimiento de mouse.
// Sin PII en logs.

export const VERSION_AVISO_PRESENCIA = "v2";

export function AvisoPrivacidad() {
  const [mostrar, setMostrar] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [detalleAbierto, setDetalleAbierto] = useState(false);

  useEffect(() => {
    let vivo = true;

    async function verificarAceptacion() {
      let aceptado = false;
      try {
        const supabase = createClientNavegador();
        const { data, error } = await supabase
          .from("presencia_aceptaciones")
          .select("version")
          .eq("version", VERSION_AVISO_PRESENCIA)
          .maybeSingle(); // RLS: solo lo propio; accepted once por versión
        aceptado = !error && Boolean(data);
      } catch {
        aceptado = false; // si no se puede verificar, mostrar (no bloquea)
      }
      if (vivo) setMostrar(!aceptado);
    }

    void verificarAceptacion();
    return () => {
      vivo = false;
    };
  }, []);

  async function aceptar() {
    if (aceptando) return;
    setAceptando(true);
    try {
      const supabase = createClientNavegador();
      const { error } = await supabase.rpc("presencia_acepta", { p_version: VERSION_AVISO_PRESENCIA });
      if (!error) setMostrar(false);
      // Si falla, no se inventa aceptación; el aviso sigue; no frena nada.
    } catch {
      // sin conexión: no se registra; tampoco rompe.
    } finally {
      setAceptando(false);
    }
  }

  if (!mostrar) return null;

  return (
    <div className="aviso aviso-atencion mb-4" role="note">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="m-0 min-w-0 flex-1 basis-64">{TEXTOS.avisoPrivacidadResumen}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
            aria-expanded={detalleAbierto}
            aria-controls="aviso-privacidad-detalle"
            onClick={() => setDetalleAbierto((abierto) => !abierto)}
          >
            {detalleAbierto ? TEXTOS.avisoPrivacidadOcultar : TEXTOS.avisoPrivacidadVer}
          </button>
          <button type="button" className="boton-sec chico" onClick={() => void aceptar()} disabled={aceptando}>
            {TEXTOS.avisoPrivacidadAcepto}
          </button>
        </div>
      </div>
      <div id="aviso-privacidad-detalle" hidden={!detalleAbierto} className="mt-3 border-t border-borde-atencion pt-3">
        <p className="m-0">{TEXTOS.avisoPrivacidad}</p>
        <p className="m-0 mt-2">{TEXTOS.avisoPrivacidadDetalle}</p>
      </div>
    </div>
  );
}
