"use client";

import {
  convieneReintentoPrecisionEstandar,
  coordenadasGpsValidas,
  motivoErrorGeolocalizacion,
  type CoordenadasGps,
  type MotivoErrorGps,
} from "@/lib/presencia/gps-obligatorio";

export type ResultadoUbicacion =
  | { ok: true; coord: CoordenadasGps }
  | { ok: false; motivo: MotivoErrorGps };

const TIMEOUT_ALTA_PRECISION_MS = 6_000;
const TIMEOUT_ESTANDAR_MS = 8_000;
const EDAD_MAXIMA_MS = 60_000;

function leerUnaVez(altaPrecision: boolean, timeoutMs: number): Promise<ResultadoUbicacion> {
  return new Promise((resolver) => {
    try {
      navigator.geolocation.getCurrentPosition(
        (posicion) => {
          const lat = posicion?.coords?.latitude;
          const lng = posicion?.coords?.longitude;
          if (coordenadasGpsValidas(lat, lng)) {
            resolver({ ok: true, coord: { lat, lng } });
          } else {
            resolver({ ok: false, motivo: "no_disponible" });
          }
        },
        (error) => {
          resolver({ ok: false, motivo: motivoErrorGeolocalizacion(error?.code) });
        },
        {
          enableHighAccuracy: altaPrecision,
          timeout: timeoutMs,
          maximumAge: EDAD_MAXIMA_MS,
        },
      );
    } catch {
      resolver({ ok: false, motivo: "no_disponible" });
    }
  });
}

// Pide la ubicación del navegador: intenta alta precisión (ideal celular/GPS) y,
// solo si devuelve timeout o no disponible, reintenta una vez con precisión
// estándar (Wi-Fi / servicios de ubicación de Windows). Si se deniega el permiso,
// corta en el acto sin insistir.
export async function solicitarPosicionNavegador(): Promise<ResultadoUbicacion> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return { ok: false, motivo: "sin_soporte" };
  }

  const primerIntento = await leerUnaVez(true, TIMEOUT_ALTA_PRECISION_MS);
  if (primerIntento.ok) return primerIntento;
  if (!convieneReintentoPrecisionEstandar(primerIntento.motivo, true)) return primerIntento;

  return leerUnaVez(false, TIMEOUT_ESTANDAR_MS);
}
