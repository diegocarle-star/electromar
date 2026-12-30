// Última ubicación verificada de ESTA pestaña, para retomar la jornada si el
// portal se recarga solo mientras está minimizado (por ejemplo, al publicarse
// una versión nueva). El navegador no entrega la ubicación a una pestaña oculta:
// sin esto, la puerta quedaba en "Verificando" y no contaba hasta abrirla.
//
// Vive en `sessionStorage` (una pestaña, nunca compartida), atada a la persona,
// y se borra al perder el permiso o al salir. No reemplaza al permiso: solo se
// usa si sigue concedido, y al volver a la vista se pide la ubicación de nuevo.

import { coordenadasGpsValidas, type CoordenadasGps, type PermisoNavegador } from "./gps-obligatorio";
import type { Almacen } from "./pestanas";

export const CLAVE_UBICACION_RECIENTE = "presencia.ubicacion_reciente";
// Alcanza para una jornada minimizada completa, no para retomar al día siguiente.
export const VIGENCIA_UBICACION_RECIENTE_MS = 12 * 60 * 60_000;

export function guardarUbicacionReciente(almacen: Almacen, usuario: string, coord: CoordenadasGps, ahoraMs: number): void {
  if (!usuario || !Number.isFinite(ahoraMs) || !coordenadasGpsValidas(coord.lat, coord.lng)) return;
  try {
    almacen.setItem(CLAVE_UBICACION_RECIENTE, JSON.stringify({ usuario, lat: coord.lat, lng: coord.lng, ms: ahoraMs }));
  } catch {
    // almacén bloqueado: tras una recarga minimizada habrá que abrir la ventana
  }
}

export function leerUbicacionReciente(almacen: Almacen, usuario: string, ahoraMs: number): CoordenadasGps | null {
  try {
    const valor: unknown = JSON.parse(almacen.getItem(CLAVE_UBICACION_RECIENTE) ?? "null");
    if (!valor || typeof valor !== "object") return null;
    const { usuario: dueno, lat, lng, ms } = valor as Record<string, unknown>;
    if (!usuario || dueno !== usuario || typeof ms !== "number") return null;
    const edad = ahoraMs - ms;
    if (!(edad >= 0 && edad <= VIGENCIA_UBICACION_RECIENTE_MS)) return null;
    return coordenadasGpsValidas(lat, lng) ? { lat: lat as number, lng: lng as number } : null;
  } catch {
    return null;
  }
}

export function borrarUbicacionReciente(almacen: Almacen): void {
  try {
    almacen.removeItem(CLAVE_UBICACION_RECIENTE);
  } catch {
    // almacén bloqueado: no hay nada guardado
  }
}

// Con qué ubicación retomar sin pedirla: solo minimizado, con el permiso
// concedido y una ubicación reciente. En cualquier otro caso se pide (`null`).
export function ubicacionParaRetomar(args: {
  permiso: PermisoNavegador;
  visible: boolean;
  reciente: CoordenadasGps | null;
}): CoordenadasGps | null {
  return args.permiso === "granted" && !args.visible ? args.reciente : null;
}
