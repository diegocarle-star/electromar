// Excel de ejemplo con el MISMO armado que "PRECIOS BIENESTAR Y EMINENTE" de
// diciembre 2026, pero con precios INVENTADOS. Cada fila es un arreglo de
// celdas (índice 0 = fila 1 del Excel, columna 0 = A).
import type { Celda, Hoja } from "./tipos";

// Función y no constante: cada fila tiene que ser un arreglo propio (si no, ponerCelda en una cambia todas).
const rangos = (): Celda[] => [null, "De 1 a 29 años", "De 30 a 39 años", "De 40 a 49 años", "De 50 a 59 años", "Mayor de 60 años"];
const detalle = (plan: string): Celda[] => ["DETALLE", plan, plan, plan, plan, plan];
const nomina = (tipo: "Directos" | "Desregulados") =>
  [`                                                             Nomina ${tipo} - Vigencia Diciembre 2026`] as Celda[];

export function ejemploDiciembre(): Hoja[] {
  const bienestar: Celda[][] = [
    [null, "BIENESTAR SALUD S.A"],
    nomina("Directos"),
    detalle("Plan RG 750"),
    rangos(),
    ["Individual", 100000, 120000.555, 130000, 150000, 250000],
    [],
    nomina("Desregulados"),
    detalle("Plan RG 750"),
    rangos(),
    ["Individual", 90000, 110000, 120000, 140000, 230000],
    [],
    ["Buenos Aires, CABA,Córdoba"],
    ["Coseguro: SI"],
    ["Capitas: 0"],
    ["RNEMP 117252"],
  ];
  const eminente: Celda[][] = [
    [null, "EMINENTE MEDICINAL S.A"],
    nomina("Directos"),
    detalle("Plan EMI 500"),
    rangos(),
    ["Individual", 95000, 115000, 125000, 145000, 240000],
    [],
    nomina("Desregulados"),
    detalle("Plan EMI 500"),
    rangos(),
    ["Individual", 85000, 105000, 115000, 135000, 225000],
    [],
    ["Córdoba"],
    ["Coseguro: NO"],
    ["Capitas: 0"],
    ["RNEMP 120689"],
    [null, "EMINENTE MEDICINAL S.A"],
    nomina("Directos"),
    detalle("Plan EMI 550"),
    rangos(),
    ["Individual", 105000, 130000, 145000, 170000, 270000],
    [],
    nomina("Desregulados"),
    detalle("Plan EMI 550"),
    rangos(),
    // Como en el Excel real: "Mayor de 60" de Desregulados más caro que Directos.
    ["Individual", 95000, 120000, 133000, 158000, 288000],
    [],
    ["Buenos Aires y CABA"],
    ["Coseguro: NO"],
    ["Capitas: 0"],
    ["RNEMP 120689"],
  ];
  return [
    { nombre: "BIENESTAR", celdas: bienestar },
    { nombre: "EMINENTE", celdas: eminente },
  ];
}

/** Borra la primera fila de la hoja cuya columna A empieza con `prefijo`. */
export function quitarFilaQueEmpiece(hojas: Hoja[], hoja: string, prefijo: string) {
  const h = hojas.find((x) => x.nombre === hoja)!;
  const i = h.celdas.findIndex((f) => typeof f[0] === "string" && f[0].startsWith(prefijo));
  if (i >= 0) h.celdas[i] = [];
}

/** Pone un valor en la fila (numerada como en Excel, desde 1) y columna (0 = A). */
export function ponerCelda(hojas: Hoja[], hoja: string, fila1: number, col0: number, valor: Celda) {
  const h = hojas.find((x) => x.nombre === hoja)!;
  const fila = h.celdas[fila1 - 1];
  while (fila.length <= col0) fila.push(null);
  fila[col0] = valor;
}
