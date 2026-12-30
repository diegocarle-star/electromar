// Formato para mostrar datos de Coberturas especiales: funciones puras,
// probadas en pruebas/coberturas. Sin "server-only".
import { TEXTOS } from "./textos";

export type NombreAfiliado = {
  apellidoNombre: string;
  esConfidencial: boolean;
  codigoConfidencial: string | null;
};

// En listas, exportaciones y avisos: si el afiliado es confidencial (HIV),
// el código y nunca el nombre. El nombre se ve solo dentro de la ficha.
export function nombreVisible(a: NombreAfiliado): string {
  if (!a.esConfidencial) return a.apellidoNombre;
  return a.codigoConfidencial ?? TEXTOS.confidencialSinCodigo;
}

// 30111222 -> 30.111.222
export const formatoDni = (dni: string) => dni.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// 20301112220 -> 20-30111222-0
export const formatoCuil = (cuil: string) =>
  /^\d{11}$/.test(cuil) ? `${cuil.slice(0, 2)}-${cuil.slice(2, 10)}-${cuil.slice(10)}` : cuil;

// AAAA-MM-DD -> DD/MM/AAAA
export function fechaCorta(fecha: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : fecha;
}
