// Reglas puras para la puerta de ubicación obligatoria (GPS 24/7).
// Sin dependencias del DOM ni de Next.js: 100 % testeable.
//
// Regla de negocio (15/12):
//   - Obligatorio para TODOS los usuarios activos (incluyendo administradores),
//     en todo horario (24/7), salvo mientras tienen contraseña provisoria
//     pendiente de cambio (para que puedan completar /cuenta) o al salir.
//   - Bloqueo estricto: sin permiso concedido y coordenadas válidas (lat/lng),
//     no se muestra el contenido del portal. Si revocan el permiso en vivo o
//     falla el refresco, vuelve a bloquearse de inmediato.

export type CoordenadasGps = {
  lat: number;
  lng: number;
};

export type PermisoNavegador = "granted" | "prompt" | "denied" | "desconocido";

export type EstadoPuertaGps =
  | "verificando"
  | "requiere_permiso"
  | "habilitado"
  | "bloqueado"
  | "no_disponible"
  | "timeout";

export type MotivoErrorGps = "denegado" | "no_disponible" | "timeout" | "sin_soporte";

export function coordenadasGpsValidas(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

// Códigos estándar de GeolocationPositionError:
// 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT.
export function motivoErrorGeolocalizacion(codigo: unknown): MotivoErrorGps {
  if (codigo === 1) return "denegado";
  if (codigo === 3) return "timeout";
  return "no_disponible";
}

export function normalizarPermisoNavegador(estado: unknown): PermisoNavegador {
  if (estado === "granted" || estado === "prompt" || estado === "denied") return estado;
  return "desconocido";
}

// Todos los usuarios internos activos deben pasar la puerta GPS, excepto cuando
// todavía tienen clave provisoria (deben poder cambiarla en /cuenta primero).
// Los usuarios externos (D11) nunca pasan por la puerta GPS.
export function requierePuertaGps(usuario: {
  activo: boolean;
  debeCambiarClave: boolean;
  esExterno?: boolean;
}): boolean {
  if (usuario.esExterno === true) return false;
  return usuario.activo === true && usuario.debeCambiarClave !== true;
}

export function estadoInicialPuertaGps(args: {
  soportaGeolocalizacion: boolean;
  permiso: PermisoNavegador;
}): EstadoPuertaGps {
  if (!args.soportaGeolocalizacion) return "no_disponible";
  if (args.permiso === "denied") return "bloqueado";
  return "verificando";
}

export function estadoTrasPosicionGps(coord: { lat: unknown; lng: unknown } | null | undefined): EstadoPuertaGps {
  if (coord && coordenadasGpsValidas(coord.lat, coord.lng)) return "habilitado";
  return "no_disponible";
}

export function estadoTrasErrorGps(motivo: MotivoErrorGps): EstadoPuertaGps {
  if (motivo === "denegado") return "bloqueado";
  if (motivo === "timeout") return "timeout";
  return "no_disponible";
}

export function estadoTrasCambioPermiso(
  permiso: PermisoNavegador,
  estadoActual: EstadoPuertaGps,
): EstadoPuertaGps {
  if (permiso === "denied") return "bloqueado";
  if (permiso === "prompt") return "requiere_permiso";
  if (permiso === "granted") {
    return estadoActual === "habilitado" ? "habilitado" : "verificando";
  }
  return estadoActual;
}

export function puedeAccederAlPortal(estado: EstadoPuertaGps, requiere: boolean): boolean {
  if (!requiere) return true;
  return estado === "habilitado";
}

// Ante TIMEOUT o POSITION_UNAVAILABLE con alta precisión, conviene reintentar
// una vez con precisión estándar (Wi-Fi / red de Windows) antes de bloquear.
// Ante PERMISSION_DENIED nunca se reintenta: se bloquea en el acto.
export function convieneReintentoPrecisionEstandar(motivo: MotivoErrorGps, altaPrecision: boolean): boolean {
  return altaPrecision && (motivo === "timeout" || motivo === "no_disponible");
}

export const MAX_FALLOS_GPS_TRANSITORIOS = 3;

// Al refrescar ubicación en segundo plano cada 5 min: si el permiso fue
// denegado/revocado o no hay soporte, bloquea y cierra de inmediato; ante
// timeouts o fallos transitorios de señal, tolera varios intentos consecutivos.
export function debeBloquearTrasErrorRefrescoGps({
  motivo,
  fallosConsecutivos,
  maxFallosTransitorios = MAX_FALLOS_GPS_TRANSITORIOS,
}: {
  motivo: MotivoErrorGps;
  fallosConsecutivos: number;
  maxFallosTransitorios?: number;
}): boolean {
  if (motivo === "denegado" || motivo === "sin_soporte") return true;
  return fallosConsecutivos >= maxFallosTransitorios;
}
