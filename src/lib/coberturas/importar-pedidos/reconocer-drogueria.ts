// Reconoce nombres de droguerías dentro de texto libre de la planilla (observaciones,
// "otros presupuestos", frases de adjudicación). Solo reconoce nombres conocidos: los alias
// de droguerias.ts y los nombres que la propia planilla usa en sus columnas de presupuesto.
import { clave } from "../importar/texto";
import { ALIAS_DROGUERIAS } from "./droguerias";

export type Mencion = { nombre: string; inicio: number; fin: number };
export type Reconocedor = (textoNormalizado: string) => Mencion[];

const LARGO_MINIMO_ALIAS = 2;
// "M.M." es demasiado corta para buscarla dentro de un texto sin confundirla con otra cosa.
const NOMBRES_SIN_BUSQUEDA_LIBRE = new Set(["M.M."]);
const LARGO_MINIMO_CATALOGO = 4;
const MAX_HUECO_FUSION = 3;
const ES_ALFANUMERICO = /[A-Z0-9]/;

// Texto en mayúsculas sin tildes; "GLM GROUP - PAMPA" se reduce a "PAMPA" para no contarla dos veces.
export function normalizarParaBuscar(texto: string): string {
  return clave(texto)
    .replace(/GLM\s+GROUP\s*-?\s*PAMPA/g, "PAMPA")
    .replace(/GLM\s+GROUP/g, "GLM");
}

type Termino = { termino: string; nombre: string };

function construirTerminos(nombresCatalogo: Iterable<string>): Termino[] {
  const porTermino = new Map<string, string>();
  for (const alias of ALIAS_DROGUERIAS) {
    if (NOMBRES_SIN_BUSQUEDA_LIBRE.has(alias.nombre)) continue;
    for (const c of alias.claves) {
      if (c.length >= LARGO_MINIMO_ALIAS) porTermino.set(clave(c), alias.nombre);
    }
  }
  for (const nombre of nombresCatalogo) {
    const c = clave(nombre);
    if (c.length >= LARGO_MINIMO_CATALOGO && !porTermino.has(c)) porTermino.set(c, nombre);
  }
  return [...porTermino].map(([termino, nombre]) => ({ termino, nombre })).sort((a, b) => b.termino.length - a.termino.length);
}

function ocurrencias(texto: string, termino: string): number[] {
  const posiciones: number[] = [];
  let desde = texto.indexOf(termino);
  while (desde >= 0) {
    const antes = texto[desde - 1] ?? " ";
    const despues = texto[desde + termino.length] ?? " ";
    if (!ES_ALFANUMERICO.test(antes) && !ES_ALFANUMERICO.test(despues)) posiciones.push(desde);
    desde = texto.indexOf(termino, desde + 1);
  }
  return posiciones;
}

// Une menciones consecutivas de la misma droguería separadas solo por signos ("GLM - PAMPA").
function fusionarContiguas(menciones: Mencion[], texto: string): Mencion[] {
  const salida: Mencion[] = [];
  for (const m of menciones) {
    const previa = salida[salida.length - 1];
    const hueco = previa ? texto.slice(previa.fin, m.inicio) : "";
    if (previa && previa.nombre === m.nombre && hueco.length <= MAX_HUECO_FUSION && !/[A-Z0-9]/.test(hueco)) {
      previa.fin = m.fin;
    } else {
      salida.push({ ...m });
    }
  }
  return salida;
}

export function crearReconocedor(nombresCatalogo: Iterable<string>): Reconocedor {
  const terminos = construirTerminos(nombresCatalogo);
  return (texto) => {
    const ocupado = new Array<boolean>(texto.length).fill(false);
    const menciones: Mencion[] = [];
    for (const { termino, nombre } of terminos) {
      for (const inicio of ocurrencias(texto, termino)) {
        const fin = inicio + termino.length;
        if (ocupado.slice(inicio, fin).some(Boolean)) continue;
        ocupado.fill(true, inicio, fin);
        menciones.push({ nombre, inicio, fin });
      }
    }
    return fusionarContiguas(menciones.sort((a, b) => a.inicio - b.inicio), texto);
  };
}
