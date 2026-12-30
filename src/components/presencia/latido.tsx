"use client";

import { useEffect, useRef } from "react";
import { iniciarPresencia, enviarLatido } from "@/app/(portal)/presencia/latida-acciones";
import type { DatosUbicacion } from "@/lib/presencia";
import { correspondeSolicitarGps } from "@/lib/presencia/gps";
import { solicitarPosicionNavegador } from "@/components/presencia/geolocalizacion";
import {
  debeBloquearTrasErrorRefrescoGps,
  type CoordenadasGps,
  type MotivoErrorGps,
} from "@/lib/presencia/gps-obligatorio";
import {
  CANAL_PRESENCIA,
  CLAVE_PESTANAS,
  decidirLider,
  debeLatirRespaldo,
  esUltimaPestana,
  leerUltimoLatidoOk,
  registrarUltimoLatidoOk,
  removerPestana,
  esLider,
  type Almacen,
} from "@/lib/presencia/pestanas";

// `<Latido />`: heartbeat de presencia montado por `<PuertaUbicacion>` recién
// cuando el usuario tiene permiso de ubicación y coordenadas válidas.
//   - Latido cada 30 s, SOLO si esta pestaña es la líder (BroadcastChannel
//     "presencia" + registro en localStorage con marca de tiempo; `storage`
//     como respaldo). `visible` = alguna pestaña visible (Page Visibility API).
//   - `presencia_iniciar` al entrar con `fuente: 'gps'` y las coordenadas
//     iniciales ya verificadas por `<PuertaUbicacion>`.
//   - Refresco de GPS automático cada 5 min en segundo plano (sin pedir nada
//     al usuario) mientras la pestaña está visible (24/7). Si falla o se revoca
//     el permiso, avisa a `<PuertaUbicacion>` (`alPerderUbicacion`) para
//     bloquear de inmediato y cerrar la sesión.
//   - `pagehide`: en la ÚLTIMA pestaña del navegador, `POST /presencia/cerrar`
//     con `fetch(..., { keepalive: true })`; sin seguir redirects.
//   - Logout cierra presencia aparte, ANTES de `signOut()`. Sin PII en logs.

const INTERVALO_MS = 30_000;
const URL_CERRAR = "/presencia/cerrar";
const URL_RELOJ_WORKER = "/presencia-reloj.js";
const COOLDOWN_RESPALDO_MS = 10_000;

type Mensaje =
  | { tipo: "entrar"; id: string; visible: boolean }
  | { tipo: "salir" | "ceder" | "cambio"; id: string }
  | { tipo: "visibilidad"; id: string; visible: boolean };

function nuevoId(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    // seguir con id inventado
  }
  return `pestana-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// localStorage si se puede; memoria simple si no (una pestaña sigue funcionando).
function crearAlmacen(): Almacen {
  const memoria = new Map<string, string>();
  const respaldo: Almacen = {
    getItem: (clave) => memoria.get(clave) ?? null,
    setItem: (clave, valor) => {
      memoria.set(clave, valor);
    },
    removeItem: (clave) => {
      memoria.delete(clave);
    },
  };
  try {
    if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  } catch {
    // storage bloqueado
  }
  return respaldo;
}

function hayPestanaVisible(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "visible";
}

function ubicacionGps(coord: CoordenadasGps): DatosUbicacion {
  return {
    ip: null,
    ciudad: null,
    provincia: null,
    pais: null,
    lat: coord.lat,
    lng: coord.lng,
    fuente: "gps",
  };
}

export function Latido({
  coordenadasIniciales,
  coordenadasRetomadas = false,
  alActualizarUbicacion,
  alPerderUbicacion,
}: {
  coordenadasIniciales: CoordenadasGps;
  /** Vienen de antes de una recarga minimizada: se piden de nuevo apenas se ve la pestaña. */
  coordenadasRetomadas?: boolean;
  alActualizarUbicacion?: (coord: CoordenadasGps) => void;
  alPerderUbicacion?: (motivo: MotivoErrorGps) => void;
}) {
  const alPerderRef = useRef(alPerderUbicacion);
  const alActualizarRef = useRef(alActualizarUbicacion);
  const coordInicialRef = useRef(coordenadasIniciales);
  const retomadasRef = useRef(coordenadasRetomadas);

  useEffect(() => {
    alPerderRef.current = alPerderUbicacion;
  }, [alPerderUbicacion]);

  useEffect(() => {
    alActualizarRef.current = alActualizarUbicacion;
  }, [alActualizarUbicacion]);

  useEffect(() => {
    coordInicialRef.current = coordenadasIniciales;
  }, [coordenadasIniciales]);

  useEffect(() => {
    const id = nuevoId();
    const almacen = crearAlmacen();
    let cancelado = false;
    let latiendo = false;
    let canal: BroadcastChannel | null = null;
    let coordenadasGps: CoordenadasGps | null = { ...coordInicialRef.current };
    let ultimaSolicitudGpsMs: number | null = retomadasRef.current ? null : Date.now();
    let pidiendoGps = false;
    let fallosGpsConsecutivos = 0;
    let saliendo = false;
    const visiblePorPestana = new Map<string, boolean>([[id, hayPestanaVisible()]]);

    function publicar(mensaje: Mensaje) {
      try {
        canal?.postMessage(mensaje);
      } catch {
        // sin BroadcastChannel: queda el respaldo por `storage`
      }
    }

    function revisarLiderazgo(): boolean {
      try {
        return decidirLider(almacen, id, Date.now());
      } catch {
        return true; // sin storage compartido, esta pestaña no puede saber que hay otra
      }
    }

    // Re-check por eventos ajenos: NUNCA escribe registro (evita ping-pong).
    function revisarLiderazgoSinRenovar(): boolean {
      try {
        return esLider(almacen, id);
      } catch {
        return true;
      }
    }

    function quedaAlgunaVisible(): boolean {
      for (const visible of visiblePorPestana.values()) if (visible) return true;
      return hayPestanaVisible();
    }

    function seDebePedirGps(): boolean {
      return correspondeSolicitarGps({
        ahoraMs: Date.now(),
        ultimaSolicitudMs: ultimaSolicitudGpsMs,
        visible: hayPestanaVisible(), // una pestaña oculta no refresca hasta volver a ser visible
        enCurso: pidiendoGps,
      });
    }

    // Refresca la ubicación cada 5 min en segundo plano (24/7). Solo bloquea y
    // cierra sesión de inmediato si revocaron el permiso o tras varios fallos
    // transitorios seguidos, para no cortar horas por un timeout momentáneo en segundo plano.
    async function pedirGpsSiCorresponde() {
      if (cancelado || saliendo || !seDebePedirGps()) return;

      pidiendoGps = true;
      ultimaSolicitudGpsMs = Date.now();
      try {
        const resultado = await solicitarPosicionNavegador();
        if (cancelado || saliendo) return;
        if (resultado.ok) {
          fallosGpsConsecutivos = 0;
          coordenadasGps = resultado.coord;
          alActualizarRef.current?.(resultado.coord);
          void latir(); // mandar posición actualizada sin esperar los 30 s
        } else {
          fallosGpsConsecutivos += 1;
          if (
            debeBloquearTrasErrorRefrescoGps({
              motivo: resultado.motivo,
              fallosConsecutivos: fallosGpsConsecutivos,
            })
          ) {
            coordenadasGps = null;
            alPerderRef.current?.(resultado.motivo);
          }
        }
      } finally {
        pidiendoGps = false;
      }
    }

    async function latir() {
      if (cancelado || saliendo || latiendo) return;
      latiendo = true;
      try {
        const ahoraMs = Date.now();
        const soyLider = revisarLiderazgo();
        const ultimoGlobal = leerUltimoLatidoOk(almacen);
        if (
          !debeLatirRespaldo({
            esLider: soyLider,
            ultimoLatidoOkMs: ultimoGlobal,
            ahoraMs,
          })
        ) {
          return;
        }
        if (!soyLider && ultimoGlobal !== null && ahoraMs - ultimoGlobal < COOLDOWN_RESPALDO_MS) {
          return;
        }

        try {
          await enviarLatido({
            visible: quedaAlgunaVisible(),
            lat: coordenadasGps?.lat ?? null,
            lng: coordenadasGps?.lng ?? null,
          });
          registrarUltimoLatidoOk(almacen, Date.now());
        } catch {
          // un latido perdido no rompe el portal; el siguiente reintenta
        }
        void pedirGpsSiCorresponde();
      } finally {
        latiendo = false;
      }
    }

    async function iniciar() {
      let soyLider = false;
      try {
        soyLider = revisarLiderazgo();
      } catch {
        soyLider = true;
      }
      if (cancelado || !soyLider || !coordenadasGps) return;

      try {
        await iniciarPresencia(ubicacionGps(coordenadasGps));
        registrarUltimoLatidoOk(almacen, Date.now());
      } catch {
        // el siguiente latido reintenta abrir sesión
      }
    }

    function alSalirPagina() {
      if (cancelado || saliendo) return;
      saliendo = true;

      revisarLiderazgo();
      let ultimaPestana = false;
      try {
        ultimaPestana = esUltimaPestana(almacen, id);
      } catch {
        ultimaPestana = true;
      }

      if (ultimaPestana) {
        try {
          void fetch(URL_CERRAR, { method: "POST", keepalive: true, redirect: "manual" }).catch(() => undefined);
        } catch {
          // sin conexión: vence por hueco >120 s
        }
      }

      retirarPestana();
    }

    function retirarPestana() {
      try {
        removerPestana(almacen, id);
      } catch {
        // nada
      }
      publicar({ tipo: "salir", id });
      visiblePorPestana.delete(id);
    }

    // Vuelve con "Atrás" desde la caché del navegador: re-verificar GPS y abrir sesión.
    function alVolverPagina(evento: PageTransitionEvent) {
      if (!evento.persisted || cancelado) return;
      saliendo = false;
      visiblePorPestana.set(id, hayPestanaVisible());
      revisarLiderazgo();
      publicar({ tipo: "entrar", id, visible: hayPestanaVisible() });
      ultimaSolicitudGpsMs = null; // fuerza relectura GPS fresca al volver de bfcache
      void iniciar();
      void pedirGpsSiCorresponde();
    }

    function alCambioStorage(evento: StorageEvent) {
      if (evento.key === null || evento.key === CLAVE_PESTANAS) revisarLiderazgoSinRenovar();
    }

    function alCambioVisibilidad() {
      if (saliendo) return;
      const visible = hayPestanaVisible();
      visiblePorPestana.set(id, visible);
      publicar({ tipo: "visibilidad", id, visible });
      void latir();
      void pedirGpsSiCorresponde(); // aunque otra pestaña sea la líder
    }

    function alMensaje(mensaje: Mensaje) {
      if (!mensaje || mensaje.id === id) return;
      if (mensaje.tipo === "salir") {
        try {
          removerPestana(almacen, mensaje.id);
        } catch {
          // nada
        }
        visiblePorPestana.delete(mensaje.id);
      } else if (mensaje.tipo === "entrar") {
        visiblePorPestana.set(mensaje.id, mensaje.visible);
      } else if (mensaje.tipo === "visibilidad") {
        visiblePorPestana.set(mensaje.id, mensaje.visible);
      }
      revisarLiderazgoSinRenovar();
    }

    // --- Montar ---
    try {
      canal = new BroadcastChannel(CANAL_PRESENCIA);
      canal.onmessage = (evento) => alMensaje(evento.data as Mensaje);
    } catch {
      canal = null;
    }

    revisarLiderazgo();
    publicar({ tipo: "entrar", id, visible: hayPestanaVisible() });

    window.addEventListener("pagehide", alSalirPagina);
    window.addEventListener("pageshow", alVolverPagina);
    window.addEventListener("storage", alCambioStorage);
    document.addEventListener("visibilitychange", alCambioVisibilidad);

    // Web Lock activo mientras vive la pestaña: desalienta que Chrome/Edge
    // congele la pestaña por Ahorro de memoria cuando el usuario trabaja en otras ventanas.
    let liberarBloqueo: (() => void) | null = null;
    try {
      if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function") {
        void navigator.locks
          .request(
            `portal-presencia-vivo-${id}`,
            () =>
              new Promise<void>((resolve) => {
                if (cancelado) resolve();
                else liberarBloqueo = resolve;
              }),
          )
          .catch(() => undefined);
      }
    } catch {
      // Web Locks no disponibles
    }

    // Reloj principal en Web Worker (no sufre throttling agresivo en segundo plano);
    // cae a window.setInterval si el navegador no soporta Workers o falla la carga.
    let worker: Worker | null = null;
    let intervaloRespaldo: number | null = null;
    const iniciarIntervaloRespaldo = () => {
      if (intervaloRespaldo === null && !cancelado) {
        intervaloRespaldo = window.setInterval(() => {
          void latir();
        }, INTERVALO_MS);
      }
    };

    try {
      if (typeof Worker !== "undefined") {
        worker = new Worker(URL_RELOJ_WORKER);
        worker.onmessage = (evento: MessageEvent<unknown>) => {
          if (evento.data === "tick") void latir();
        };
        worker.onerror = () => {
          try {
            worker?.terminate();
          } catch {
            // nada
          }
          worker = null;
          iniciarIntervaloRespaldo();
        };
        worker.postMessage({ tipo: "iniciar", intervaloMs: INTERVALO_MS });
      } else {
        iniciarIntervaloRespaldo();
      }
    } catch {
      worker = null;
      iniciarIntervaloRespaldo();
    }

    void iniciar();

    return () => {
      cancelado = true;
      liberarBloqueo?.();
      liberarBloqueo = null;
      if (worker) {
        try {
          worker.postMessage({ tipo: "detener" });
          worker.terminate();
        } catch {
          // nada
        }
        worker = null;
      }
      if (intervaloRespaldo !== null) {
        window.clearInterval(intervaloRespaldo);
        intervaloRespaldo = null;
      }
      window.removeEventListener("pagehide", alSalirPagina);
      window.removeEventListener("pageshow", alVolverPagina);
      window.removeEventListener("storage", alCambioStorage);
      document.removeEventListener("visibilitychange", alCambioVisibilidad);
      retirarPestana();
      coordenadasGps = null;
      try {
        canal?.close();
      } catch {
        // nada
      }
      canal = null;
    };
  }, []);

  return null;
}
