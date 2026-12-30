"use client";

// `/presencia`: mapa con Leaflet + tiles de OpenStreetMap.
//   - `dynamic(..., { ssr: false })` para no tocar `window` en SSR.
//   - Carga gradual: si Leaflet no carga, el resto de la lista sigue.
//   - Un pin por conectado; GPS = punto exacto; IP = centro de la ciudad.
//   - Popup con nombre + estado. Sin datos de afiliados; sin PII en logs.
//   - `MapaConectados` reusa `refrescarLista()` con polling 45 s; solo datos
//     propios + personal. Fuente visible: Ubicación GPS / Ubicación por IP.

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMapa, Marker as LeafletMarcador } from "leaflet";
import "leaflet/dist/leaflet.css";
import { refrescarLista } from "@/app/(portal)/presencia/acciones";
import type { FilaViva } from "@/lib/presencia/alertas";
import type { EstadoVivo } from "@/lib/presencia/tipos";
import { NOMBRE_ESTADO_VIVO, TEXTOS, TEXTOS_MAPA } from "@/lib/presencia/textos";
import { Etiqueta } from "./etiqueta";

type LeafletNamespace = typeof import("leaflet");

export type PinPresencia = {
  perfil_id: string;
  nombre: string;
  estado: EstadoVivo;
  lat: number;
  lng: number;
  fuente: "gps" | "ip";
};

const INTERVALO_MS = 45_000; // polling 30–60 s, igual que la lista
const CENTRO_BUENOS_AIRES: [number, number] = [-34.603722, -58.381592];
const ZOOM_INICIAL = 10;

// OpenStreetMap (CARTO pasó a pedir API key). CSP: `img-src https://tile.openstreetmap.org`.
const TILES_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

// Alto del mapa: más bajo cuando no hay pines, para que no parezca roto.
const ALTO_CON_PINES = 380;
const ALTO_SIN_PINES = 220;

const ESTADOS_CON_PIN = new Set<EstadoVivo>(["conectado", "fuera_horario"]);

function numeroFinito(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}

function pinValido(pin: PinPresencia): boolean {
  return (
    numeroFinito(pin.lat) &&
    numeroFinito(pin.lng) &&
    pin.lat >= -90 &&
    pin.lat <= 90 &&
    pin.lng >= -180 &&
    pin.lng <= 180
  );
}

export function pinesDeFilas(filas: FilaViva[]): PinPresencia[] {
  const pines: PinPresencia[] = [];
  for (const fila of filas ?? []) {
    if (!ESTADOS_CON_PIN.has(fila.estado)) continue;
    const sesion = fila.sesion;
    if (!sesion || !numeroFinito(sesion.lat) || !numeroFinito(sesion.lng)) continue;
    const pin: PinPresencia = {
      perfil_id: fila.perfil_id,
      nombre: fila.nombre || fila.usuario || fila.perfil_id,
      estado: fila.estado,
      lat: sesion.lat,
      lng: sesion.lng,
      fuente: sesion.fuente === "gps" ? "gps" : "ip",
    };
    if (pinValido(pin)) pines.push(pin);
  }
  return pines;
}

function contenidoPopup(pin: PinPresencia): HTMLElement {
  const contenido = document.createElement("div");
  contenido.className = "pin-presencia-popup";

  const nombre = document.createElement("strong");
  nombre.textContent = pin.nombre;
  nombre.style.display = "block";

  const estado = document.createElement("span");
  estado.textContent = NOMBRE_ESTADO_VIVO[pin.estado] ?? pin.estado;
  estado.style.display = "block";

  const fuente = document.createElement("span");
  fuente.style.display = "block";
  fuente.className = "text-sm";
  fuente.textContent = pin.fuente === "gps" ? TEXTOS.ubicacionPorGps : TEXTOS.ubicacionPorIp;

  contenido.append(nombre, estado, fuente);
  return contenido;
}

function htmlPin(pin: PinPresencia): string {
  // Sin íconos externos. Color + borde blanco; estilos inline (CSP propio ya
  // permite `style-src 'unsafe-inline'`; Leaflet también inyecta estilos).
  const color = pin.fuente === "gps" ? "var(--color-verde)" : "var(--color-bordo)";
  return (
    `<span style="display:block;width:16px;height:16px;border-radius:50%;` +
    `background:${color};border:2px solid var(--color-superficie);` +
    `box-shadow:0 1px 3px rgb(31 36 48 / 0.4);"></span>`
  );
}

// ---------- Mapa Leaflet ----------

function MapaLeafletImpl({ pines }: { pines: PinPresencia[] }) {
  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const mapaRef = useRef<LeafletMapa | null>(null);
  const marcadoresRef = useRef<LeafletMarcador[]>([]);
  const [leaflet, setLeaflet] = useState<LeafletNamespace | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    let vivo = true;

    async function cargarMapa() {
      try {
        const modulo = await import("leaflet");
        const L = (modulo as unknown as { default?: LeafletNamespace }).default ?? (modulo as unknown as LeafletNamespace);
        if (!vivo || !contenedorRef.current || mapaRef.current) return;

        // La rueda y el gesto no atrapan el scroll de la página: la rueda solo
        // zoomea después de tocar el mapa, y en celular un dedo desplaza la
        // página (el zoom con dos dedos sigue andando).
        const mapa = L.map(contenedorRef.current, {
          scrollWheelZoom: false,
          dragging: !L.Browser.mobile,
          attributionControl: true,
        }).setView(CENTRO_BUENOS_AIRES, ZOOM_INICIAL);
        mapa.on("click", () => mapa.scrollWheelZoom.enable());
        mapa.on("mouseout", () => mapa.scrollWheelZoom.disable());
        L.tileLayer(TILES_URL, { attribution: TEXTOS_MAPA.atribucion, maxZoom: 19 }).addTo(mapa);
        mapaRef.current = mapa;
        setLeaflet(L);
        setCargando(false);
      } catch {
        if (!vivo) return;
        setFallo(true); // sin librería / sin tiles: el resto no se rompe
        setCargando(false);
      }
    }

    void cargarMapa();
    return () => {
      vivo = false;
      for (const marcador of marcadoresRef.current) {
        try {
          marcador.remove();
        } catch {
          // nada
        }
      }
      marcadoresRef.current = [];
      try {
        mapaRef.current?.remove();
      } catch {
        // nada
      }
      mapaRef.current = null;
    };
  }, []);

  const pinesValidos = useMemo(() => pines.filter(pinValido), [pines]);
  const sinPines = pinesValidos.length === 0;

  // Al cambiar el alto, Leaflet tiene que volver a medir el contenedor.
  useEffect(() => {
    mapaRef.current?.invalidateSize();
  }, [sinPines, leaflet]);

  useEffect(() => {
    const L = leaflet;
    const mapa = mapaRef.current;
    if (!L || !mapa) return;

    for (const marcador of marcadoresRef.current) {
      try {
        marcador.remove();
      } catch {
        // nada
      }
    }
    marcadoresRef.current = [];

    for (const pin of pinesValidos) {
      const icono = L.divIcon({
        className: "pin-presencia",
        html: htmlPin(pin),
        iconSize: [20, 20],
        iconAnchor: [10, 20],
        popupAnchor: [0, -18],
      });
      const marcador = L.marker([pin.lat, pin.lng], { icon: icono, title: pin.nombre });
      marcador.bindPopup(contenidoPopup(pin));
      marcador.addTo(mapa);
      marcadoresRef.current.push(marcador);
    }

    if (pinesValidos.length === 0) {
      mapa.setView(CENTRO_BUENOS_AIRES, ZOOM_INICIAL);
    } else if (pinesValidos.length === 1) {
      const pin = pinesValidos[0];
      if (pin) mapa.setView([pin.lat, pin.lng], 13);
    } else {
      const bounds = L.latLngBounds(pinesValidos.map((pin) => [pin.lat, pin.lng] as [number, number]));
      if (bounds.isValid()) mapa.fitBounds(bounds.pad(0.15), { maxZoom: 14 });
    }
  }, [leaflet, pinesValidos]);

  return (
    <div className="relative">
      <div
        ref={contenedorRef}
        className="mapa-presencia"
        style={{ height: sinPines ? ALTO_SIN_PINES : ALTO_CON_PINES, width: "100%" }}
        aria-label={TEXTOS_MAPA.titulo}
      />
      {!cargando && !fallo && sinPines ? (
        <div className="mapa-vacio" role="status">
          <p className="mapa-vacio-titulo">{TEXTOS_MAPA.sinPinesTitulo}</p>
          <p>{TEXTOS_MAPA.sinPinesDetalle}</p>
        </div>
      ) : null}
      {cargando ? <p className="aviso mt-3">{TEXTOS_MAPA.cargando}</p> : null}
      {fallo ? (
        <p className="aviso aviso-atencion mt-3" role="note">
          {TEXTOS_MAPA.errorMapa}
        </p>
      ) : null}
    </div>
  );
}

export const MapaPresencia = dynamic(() => Promise.resolve(MapaLeafletImpl), {
  ssr: false,
  loading: () => <p className="aviso">{TEXTOS_MAPA.cargando}</p>,
});

// ---------- Contenedor con polling (un pin por conectado) ----------

export function MapaConectados({ filasIniciales = [] }: { filasIniciales?: FilaViva[] }) {
  const [filas, setFilas] = useState<FilaViva[]>(filasIniciales ?? []);
  const [fallo, setFallo] = useState(false);

  const actualizar = useCallback(async () => {
    try {
      const nuevas = await refrescarLista();
      setFilas(Array.isArray(nuevas) ? nuevas : []);
      setFallo(false);
    } catch {
      setFallo(true); // una actualización perdida no rompe el mapa; siguiente intento
    }
  }, []);

  useEffect(() => {
    const i = window.setInterval(() => void actualizar(), INTERVALO_MS);
    const alVer = () => {
      if (document.visibilityState === "visible") void actualizar();
    };
    document.addEventListener("visibilitychange", alVer);
    return () => {
      window.clearInterval(i);
      document.removeEventListener("visibilitychange", alVer);
    };
  }, [actualizar]);

  const pines = useMemo(() => pinesDeFilas(filas), [filas]);

  return (
    <section className="panel mt-4" aria-label={TEXTOS_MAPA.titulo}>
      <h3 className="subtitulo">{TEXTOS_MAPA.titulo}</h3>
      <p className="bajada mt-1">{TEXTOS_MAPA.bajada}</p>
      <div className="mt-3">
        <MapaPresencia pines={pines} />
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <Etiqueta tono="ok">{TEXTOS.ubicacionPorGps}</Etiqueta>
        <Etiqueta tono="atencion">{TEXTOS.ubicacionPorIp}</Etiqueta>
        <span className="text-gris">{TEXTOS_MAPA.conteo(pines.length)}</span>
      </p>
      {fallo ? (
        <p className="aviso aviso-error mt-3" role="alert">
          {TEXTOS_MAPA.errorCarga}
        </p>
      ) : null}
    </section>
  );
}
