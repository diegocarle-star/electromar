// Libro de notas de una fila: garantiza que ninguna celda con texto se pierda en silencio.
// Cada campo propio "consume" las columnas que guarda completas; lo que queda sin consumir
// se copia a observaciones con la etiqueta de su columna.
import { compactar } from "../importar/texto";
import { largo } from "../validar";
import { mostrarCelda, soloAlfanumerico, textoCelda, type FilaPlanilla } from "./planilla";
import { recortarTextoLinea } from "./parsear";

const SEPARADOR_NOTAS = " | ";
// Solo se descartan repetidos de frases largas: un "SI" o un "1" de otra columna se conserva.
const MIN_HUELLA = 12;

export type Libro = {
  consumir: (...columnas: (number | undefined)[]) => void;
  estaConsumida: (columna: number | undefined) => boolean;
  nota: (etiqueta: string, texto: string | null | undefined) => void;
  sueltas: () => void;
  notas: () => string[];
};

export function crearLibro(celdas: FilaPlanilla, etiquetas: readonly string[]): Libro {
  const consumidas = new Set<number>();
  const notas: string[] = [];
  const vistos = new Set<string>();

  const nota = (etiqueta: string, texto: string | null | undefined) => {
    const limpio = texto ? compactar(texto) : "";
    if (limpio === "") return;
    const huella = soloAlfanumerico(limpio);
    if (huella.length >= MIN_HUELLA && vistos.has(huella)) return;
    vistos.add(huella);
    notas.push(etiqueta === "" ? limpio : `${etiqueta}: ${limpio}`);
  };

  return {
    consumir: (...columnas) => columnas.forEach((c) => c !== undefined && consumidas.add(c)),
    estaConsumida: (columna) => columna !== undefined && consumidas.has(columna),
    nota,
    sueltas: () => {
      celdas.forEach((celda, i) => {
        if (!consumidas.has(i)) nota(etiquetas[i] ?? `Columna ${i + 1}`, mostrarCelda(celda));
      });
    },
    notas: () => notas,
  };
}

// Une las notas con " | "; si pasa el tope, corta y avisa (el texto completo no entra en la base).
export function unirNotas(partes: readonly string[], max: number): { texto: string | null; recortado: boolean } {
  const limpias = partes.map((p) => compactar(p)).filter(Boolean);
  if (limpias.length === 0) return { texto: null, recortado: false };
  const unido = limpias.join(SEPARADOR_NOTAS);
  if (largo(unido) <= max) return { texto: unido, recortado: false };
  return { texto: recortarTextoLinea(unido, max).texto, recortado: true };
}

export const hayTexto = (celda: unknown): boolean => textoCelda(celda) !== "";
