// Datos por plan (tipo, comercializable y tasa) guardados en ESTE navegador,
// para no cargarlos cada mes. No van a la base: no son datos de afiliados,
// pero tampoco hace falta compartirlos entre computadoras.
// localStorage puede no estar (modo privado o bloqueado): todo va en try/catch
// y la herramienta sigue andando, solo que sin recordar.

import type { DatosPlan } from "./armar";

export const CLAVE_GUARDADO = "cuadros-tarifarios:planes";

export function esDatosPlan(x: unknown): x is DatosPlan {
  if (!x || typeof x !== "object") return false;
  const d = x as Record<string, unknown>;
  return (
    (d.tipo === "I" || d.tipo === "P") &&
    (d.comercializable === 0 || d.comercializable === 1) &&
    typeof d.tasaPorcentaje === "number" &&
    Number.isFinite(d.tasaPorcentaje) &&
    d.tasaPorcentaje >= 0 &&
    d.tasaPorcentaje <= 100
  );
}

/** Lee lo guardado. `disponible` es false si el navegador no deja guardar. */
export function leerDatosGuardados(): { datos: Record<string, DatosPlan>; disponible: boolean } {
  let crudo: string | null;
  try {
    crudo = globalThis.localStorage.getItem(CLAVE_GUARDADO);
  } catch {
    return { datos: {}, disponible: false };
  }
  const datos: Record<string, DatosPlan> = {};
  if (!crudo) return { datos, disponible: true };
  try {
    const obj: unknown = JSON.parse(crudo);
    if (obj && typeof obj === "object" && !Array.isArray(obj))
      for (const [clave, valor] of Object.entries(obj)) if (esDatosPlan(valor)) datos[clave] = valor;
  } catch {
    // JSON roto: se ignora y se empieza de cero.
  }
  return { datos, disponible: true };
}

/** Guarda; devuelve false si el navegador no lo permitió. */
export function guardarDatos(datos: Record<string, DatosPlan>): boolean {
  try {
    globalThis.localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(datos));
    return true;
  } catch {
    return false;
  }
}
