// Cotizaciones 4.ª, 5.ª… que la planilla anota como texto libre (observaciones, "otros
// presupuestos"…). Solo se crea una cotización cuando hay una droguería conocida seguida
// directamente de su importe, o de "no cotiza". Ante la duda no se crea nada: el texto
// original siempre queda en observaciones.
import { MAX_COTIZACIONES } from "./cotizaciones";
import { parsearMontoExcel } from "./parsear";
import { normalizarParaBuscar, type Mencion, type Reconocedor } from "./reconocer-drogueria";
import type { CotizacionImportable } from "./tipos";

const PRECIO_DIRECTO = /^\s*[:=(]?\s*\$\s*(\d[\d.,]*)/;
// Un importe con una letra, un guion o más dígitos pegados ("$99,9M", "$999-999", "$9,999 ,999.99") no es
// claro: no se toma. Tampoco el que mezcla puntos y comas con tres dígitos al final ("$999.999,999").
const PEGADO_AL_IMPORTE = /^(?:[A-Za-z]|[-/]\d|\s?[.,]\d)/;
const MEZCLA_DUDOSA = /^(?=.*\.)(?=.*,).*[.,]\d{3}$/;

function importeClaro(textoNumerico: string): number | null {
  const limpio = textoNumerico.replace(/[.,]+$/, "");
  if (MEZCLA_DUDOSA.test(limpio)) return null;
  const monto = parsearMontoExcel(`$ ${limpio}`);
  return monto.estado === "ok" ? monto.valor : null;
}
const NO_COTIZA = /^\s*[-–]?\s*NO\s+COTIZ\w*/;
const SEPARADOR_DE_LISTA = /^\s*(?:\/|,|&|Y|-|–)\s*$/;
const NOTA_ORIGEN = "Tomada del texto de la planilla";

type Grupo = { menciones: Mencion[]; ultimo: number };

// Menciones seguidas solo por "/", ",", "Y"…: "ROSFAR / C&C - NO COTIZA" nombra a las dos.
function agruparLista(menciones: readonly Mencion[], desde: number, texto: string): Grupo {
  const grupo: Mencion[] = [menciones[desde]];
  let ultimo = desde;
  while (ultimo + 1 < menciones.length) {
    const entre = texto.slice(menciones[ultimo].fin, menciones[ultimo + 1].inicio);
    if (!SEPARADOR_DE_LISTA.test(entre)) break;
    ultimo += 1;
    grupo.push(menciones[ultimo]);
  }
  return { menciones: grupo, ultimo };
}

const nuevaCotizacion = (drogueria: string, importe: number | null): CotizacionImportable => ({
  drogueria,
  estado: importe === null ? "no_cotiza" : "completa",
  tipo_oferta: "marca",
  importe,
  observaciones: NOTA_ORIGEN,
});

function extraerDeTexto(texto: string, reconocer: Reconocedor, ya: Set<string>, salida: CotizacionImportable[]): void {
  const normalizado = normalizarParaBuscar(texto);
  const menciones = reconocer(normalizado);
  const agregar = (cot: CotizacionImportable) => {
    if (ya.has(cot.drogueria) || salida.length >= MAX_COTIZACIONES) return;
    ya.add(cot.drogueria);
    salida.push(cot);
  };

  for (let i = 0; i < menciones.length; i++) {
    const resto = normalizado.slice(menciones[i].fin);
    const precio = PRECIO_DIRECTO.exec(resto);
    if (precio) {
      const importe = PEGADO_AL_IMPORTE.test(resto.slice(precio[0].length)) ? null : importeClaro(precio[1]);
      if (importe !== null) agregar(nuevaCotizacion(menciones[i].nombre, importe));
      continue;
    }
    const grupo = agruparLista(menciones, i, normalizado);
    const cierre = grupo.menciones[grupo.menciones.length - 1];
    // Solo se saltea el grupo si de verdad termina en "no cotiza": en "A - B $precio" la
    // droguería B todavía tiene que mirarse sola para tomar su importe.
    if (NO_COTIZA.test(normalizado.slice(cierre.fin))) {
      for (const m of grupo.menciones) agregar(nuevaCotizacion(m.nombre, null));
      i = grupo.ultimo;
    }
  }
}

export function extraerCotizacionesTexto(
  textos: readonly string[],
  existentes: readonly CotizacionImportable[],
  reconocer: Reconocedor,
): CotizacionImportable[] {
  const ya = new Set(existentes.map((c) => c.drogueria));
  const nuevas: CotizacionImportable[] = [];
  const cupo = MAX_COTIZACIONES - existentes.length;
  for (const texto of textos) {
    if (nuevas.length >= cupo) break;
    extraerDeTexto(texto, reconocer, ya, nuevas);
  }
  return nuevas.slice(0, Math.max(cupo, 0));
}
