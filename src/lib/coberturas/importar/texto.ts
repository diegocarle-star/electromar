// Limpieza de las celdas del Excel. Funciones puras.
import { largo } from "../validar";

// Una celda puede venir como texto o como número (según cómo la lea SheetJS).
export const celdaATexto = (celda: unknown): string => {
  if (typeof celda === "string") return celda;
  if (typeof celda === "number" && Number.isFinite(celda)) return String(celda);
  return "";
};

// Espacios, tabulaciones y saltos de línea seguidos pasan a un solo espacio.
export const compactar = (texto: string): string => texto.replace(/\s+/g, " ").trim();

// Para comparar: sin tildes, en mayúsculas y con espacios simples.
export const clave = (texto: string): string =>
  compactar(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();

export type TextoAcotado = { texto: string; recortado: boolean };

// Recorta a `max` caracteres (como los cuenta la base), preferentemente en un
// espacio, y marca el corte con "…". Si entra, lo devuelve igual.
export function acotar(texto: string, max: number): TextoAcotado {
  if (largo(texto) <= max) return { texto, recortado: false };
  const caracteres = Array.from(texto)
    .slice(0, max - 1)
    .join("");
  const ultimoEspacio = caracteres.lastIndexOf(" ");
  const base = ultimoEspacio > max * 0.6 ? caracteres.slice(0, ultimoEspacio) : caracteres;
  return { texto: `${base.trimEnd()}…`, recortado: true };
}
