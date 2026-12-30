// Utilidades de lectura de celdas del Excel de cotizaciones (SheetJS raw: true).
import { celdaATexto, clave, compactar } from "../importar/texto";
import { serialExcelAFecha } from "./parsear";

export type FilaPlanilla = readonly unknown[];

const FECHA_SOLA = /^\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]\s*(\d{2}|\d{4})$/;
const MAX_ETIQUETA = 40;

export const textoCelda = (celda: unknown): string => compactar(celdaATexto(celda));

// Texto sin tildes ni signos, para comparar contenidos sin importar el formato.
export const soloAlfanumerico = (texto: string): string => clave(texto).replace(/[^A-Z0-9]/g, "");

// ¿La celda es una fecha "pura" (serial de Excel o dd/mm/aaaa) y no un texto con una fecha adentro?
export function esCeldaFecha(celda: unknown): boolean {
  if (typeof celda === "number") return serialExcelAFecha(celda) !== null;
  return typeof celda === "string" && FECHA_SOLA.test(compactar(celda));
}

const aDiaMesAnio = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Cómo se muestra una celda al copiarla a observaciones: los seriales de fecha se pasan a dd/mm/aaaa.
export function mostrarCelda(celda: unknown): string {
  if (typeof celda === "number") {
    const iso = serialExcelAFecha(celda);
    return iso ? aDiaMesAnio(iso) : String(celda);
  }
  return textoCelda(celda);
}

// Etiqueta corta de una columna a partir de su título ("Columna N" si no tiene).
export function etiquetaDeTitulo(titulo: unknown, indice: number): string {
  const limpio = textoCelda(titulo);
  if (limpio === "") return `Columna ${indice + 1}`;
  const minuscula = limpio.toLowerCase();
  const capitalizada = minuscula.charAt(0).toUpperCase() + minuscula.slice(1);
  return capitalizada.length > MAX_ETIQUETA ? `${capitalizada.slice(0, MAX_ETIQUETA - 1).trimEnd()}…` : capitalizada;
}

// Etiquetas de todas las columnas; "MONTO" toma el nombre del presupuesto que lo precede.
export function etiquetasDeColumnas(encabezado: FilaPlanilla, ancho: number): string[] {
  const etiquetas: string[] = [];
  for (let i = 0; i < ancho; i++) {
    const base = etiquetaDeTitulo(encabezado[i], i);
    etiquetas.push(/^MONTO$/.test(clave(textoCelda(encabezado[i]))) && i > 0 ? `${etiquetas[i - 1]} (monto)` : base);
  }
  return etiquetas;
}
