"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cerrarPresencia } from "@/app/(portal)/presencia/latida-acciones";
import { Logo } from "@/components/marca";
import { Latido } from "@/components/presencia/latido";
import { solicitarPosicionNavegador } from "@/components/presencia/geolocalizacion";
import {
  estadoInicialPuertaGps,
  estadoTrasCambioPermiso,
  estadoTrasErrorGps,
  estadoTrasPosicionGps,
  normalizarPermisoNavegador,
  type CoordenadasGps,
  type EstadoPuertaGps,
  type MotivoErrorGps,
} from "@/lib/presencia/gps-obligatorio";
import { TEXTOS_PUERTA_GPS } from "@/lib/presencia/textos";
import {
  borrarUbicacionReciente,
  guardarUbicacionReciente,
  leerUbicacionReciente,
  ubicacionParaRetomar,
} from "@/lib/presencia/ubicacion-reciente";
import type { Almacen } from "@/lib/presencia/pestanas";

// Puerta bloqueante de ubicación obligatoria (15/12):
//   - Mientras no haya permiso concedido y coordenadas válidas (lat/lng), no se
//     renderiza el contenido del portal (`children`). Siempre queda visible el
//     botón "Salir".
//   - Escucha cambios en vivo de la Permissions API: si la persona revoca el
//     permiso desde el candado mientras trabaja, bloquea al instante y cierra
//     la sesión de presencia.
//   - Cuando ya tiene coordenadas válidas, monta `<Latido />` pasándole esas
//     coordenadas iniciales (abre la sesión directamente con `fuente: 'gps'`).
//   - Si la página se recarga sola estando minimizada, el navegador no entrega
//     la ubicación hasta que se la vuelva a ver: con el permiso concedido, retoma
//     con la última verificada en esta pestaña y la refresca al volver a la vista.

// `sessionStorage` puede estar bloqueado y tira al leer la propiedad: ahí no se retoma.
const almacenPestana: Almacen = {
  getItem: (clave) => window.sessionStorage.getItem(clave),
  setItem: (clave, valor) => window.sessionStorage.setItem(clave, valor),
  removeItem: (clave) => window.sessionStorage.removeItem(clave),
};

export function PuertaUbicacion({
  nombre,
  usuario,
  alSalir,
  children,
}: {
  nombre: string;
  usuario: string;
  alSalir: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [estado, setEstado] = useState<EstadoPuertaGps>("verificando");
  const [coordenadas, setCoordenadas] = useState<CoordenadasGps | null>(null);
  const [retomada, setRetomada] = useState(false);
  const [solicitando, setSolicitando] = useState(false);

  const estadoRef = useRef<EstadoPuertaGps>("verificando");
  const montadoRef = useRef(true);
  const solicitandoRef = useRef(false);

  const actualizarEstado = useCallback((nuevo: EstadoPuertaGps) => {
    estadoRef.current = nuevo;
    setEstado(nuevo);
  }, []);

  const pedirUbicacion = useCallback(async () => {
    if (solicitandoRef.current || !montadoRef.current) return;
    solicitandoRef.current = true;
    setSolicitando(true);
    actualizarEstado("verificando");

    const resultado = await solicitarPosicionNavegador();
    solicitandoRef.current = false;
    if (!montadoRef.current) return;
    setSolicitando(false);

    if (resultado.ok) {
      guardarUbicacionReciente(almacenPestana, usuario, resultado.coord, Date.now());
      setRetomada(false);
      setCoordenadas(resultado.coord);
      actualizarEstado(estadoTrasPosicionGps(resultado.coord));
      return;
    }

    setCoordenadas(null);
    actualizarEstado(estadoTrasErrorGps(resultado.motivo));
  }, [actualizarEstado, usuario]);

  const recordarUbicacion = useCallback(
    (coord: CoordenadasGps) => guardarUbicacionReciente(almacenPestana, usuario, coord, Date.now()),
    [usuario],
  );

  const manejarPerdidaUbicacion = useCallback(
    (motivo: MotivoErrorGps) => {
      if (!montadoRef.current) return;
      borrarUbicacionReciente(almacenPestana);
      setCoordenadas(null);
      actualizarEstado(estadoTrasErrorGps(motivo));
      void cerrarPresencia();
    },
    [actualizarEstado],
  );

  useEffect(() => {
    montadoRef.current = true;
    let permisoStatus: PermissionStatus | null = null;
    let manejadorCambio: (() => void) | null = null;

    async function inicializar() {
      const soporta = typeof navigator !== "undefined" && Boolean(navigator.geolocation);
      if (!soporta) {
        actualizarEstado(estadoInicialPuertaGps({ soportaGeolocalizacion: false, permiso: "desconocido" }));
        return;
      }

      let permiso = normalizarPermisoNavegador(undefined);
      try {
        if (navigator.permissions && typeof navigator.permissions.query === "function") {
          permisoStatus = await navigator.permissions.query({ name: "geolocation" });
          if (!montadoRef.current) return;
          permiso = normalizarPermisoNavegador(permisoStatus.state);

          manejadorCambio = () => {
            if (!montadoRef.current || !permisoStatus) return;
            const nuevoPermiso = normalizarPermisoNavegador(permisoStatus.state);
            const previo = estadoRef.current;
            const siguiente = estadoTrasCambioPermiso(nuevoPermiso, previo);

            if (siguiente !== "habilitado") {
              borrarUbicacionReciente(almacenPestana);
              setCoordenadas(null);
              if (previo === "habilitado") void cerrarPresencia();
            }
            actualizarEstado(siguiente);
            if (siguiente === "verificando") {
              void pedirUbicacion();
            }
          };
          permisoStatus.addEventListener("change", manejadorCambio);
        }
      } catch {
        // Safari u otros navegadores sin Permissions API para geolocation: pedir directo.
        permiso = "desconocido";
      }

      if (!montadoRef.current) return;
      const paraRetomar = ubicacionParaRetomar({
        permiso,
        visible: document.visibilityState === "visible",
        reciente: leerUbicacionReciente(almacenPestana, usuario, Date.now()),
      });
      if (paraRetomar) {
        setRetomada(true);
        setCoordenadas(paraRetomar);
        actualizarEstado("habilitado");
        return;
      }

      const inicial = estadoInicialPuertaGps({ soportaGeolocalizacion: true, permiso });
      actualizarEstado(inicial);
      if (inicial === "verificando") {
        void pedirUbicacion();
      }
    }

    void inicializar();

    return () => {
      montadoRef.current = false;
      // Al salir del portal (no al recargar: ahí React no desmonta) no queda guardada.
      borrarUbicacionReciente(almacenPestana);
      if (permisoStatus && manejadorCambio) {
        permisoStatus.removeEventListener("change", manejadorCambio);
      }
    };
  }, [actualizarEstado, pedirUbicacion, usuario]);

  if (estado === "habilitado" && coordenadas) {
    return (
      <>
        <Latido
          coordenadasIniciales={coordenadas}
          coordenadasRetomadas={retomada}
          alActualizarUbicacion={recordarUbicacion}
          alPerderUbicacion={manejarPerdidaUbicacion}
        />
        {children}
      </>
    );
  }

  const titulo =
    estado === "verificando"
      ? TEXTOS_PUERTA_GPS.verificandoTitulo
      : estado === "requiere_permiso"
        ? TEXTOS_PUERTA_GPS.requiereTitulo
        : estado === "bloqueado"
          ? TEXTOS_PUERTA_GPS.bloqueadoTitulo
          : estado === "timeout"
            ? TEXTOS_PUERTA_GPS.timeoutTitulo
            : TEXTOS_PUERTA_GPS.noDisponibleTitulo;

  const bajada =
    estado === "verificando"
      ? TEXTOS_PUERTA_GPS.verificandoBajada
      : estado === "requiere_permiso"
        ? TEXTOS_PUERTA_GPS.requiereBajada
        : estado === "bloqueado"
          ? TEXTOS_PUERTA_GPS.bloqueadoBajada
          : estado === "timeout"
            ? TEXTOS_PUERTA_GPS.timeoutBajada
            : TEXTOS_PUERTA_GPS.noDisponibleBajada;

  const pasos =
    estado === "bloqueado"
      ? TEXTOS_PUERTA_GPS.pasosBloqueado
      : estado === "no_disponible" || estado === "timeout"
        ? TEXTOS_PUERTA_GPS.pasosDispositivo
        : null;

  const textoBoton =
    estado === "requiere_permiso"
      ? TEXTOS_PUERTA_GPS.botonActivar
      : estado === "bloqueado"
        ? TEXTOS_PUERTA_GPS.botonReintentarBloqueado
        : TEXTOS_PUERTA_GPS.botonReintentar;

  const esError = estado === "bloqueado" || estado === "no_disponible" || estado === "timeout";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-papel px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex items-center justify-between gap-4">
          <Logo ancho={175} prioridad />
          <div className="text-right text-sm text-gris">
            <div className="font-semibold text-oscuro">{nombre}</div>
            <div>{usuario}</div>
          </div>
        </div>

        <section
          className="panel"
          role={esError ? "alert" : "status"}
          aria-live="polite"
        >
          <h1 className="titulo">{titulo}</h1>
          <p className="bajada mt-2">{bajada}</p>

          {pasos && (
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-tinta">
              {pasos.map((paso) => (
                <li key={paso}>{paso}</li>
              ))}
            </ol>
          )}

          <div className="aviso aviso-atencion mt-5 text-sm">
            {TEXTOS_PUERTA_GPS.notaPrivacidad}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {estado !== "verificando" && (
              <button
                type="button"
                className="boton"
                disabled={solicitando}
                onClick={() => void pedirUbicacion()}
              >
                {textoBoton}
              </button>
            )}
            <form action={alSalir}>
              <button type="submit" className="boton-sec">
                {TEXTOS_PUERTA_GPS.botonSalir}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
