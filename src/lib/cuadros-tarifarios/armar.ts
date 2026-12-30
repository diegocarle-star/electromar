// Armado del CSV de Cuadros Tarifarios para la SSS (Res. 645/2025) a partir de
// los bloques leídos del Excel y de los datos que carga la persona por plan.
//
// Formato (manual de la SSS): campos separados por "|", punto decimal, sin
// fila de encabezados, una línea por plan + rango de edad + región + modalidad.
// Fin de línea CRLF (el estándar de CSV), sin salto al final, solo ASCII.

import { sinTildes } from "./leer";
import type { Bloque, Hallazgo } from "./tipos";

/** Lo que el Excel no trae y completa la persona, por plan. */
export type DatosPlan = {
  tipo: "I" | "P"; // Integral o Parcial
  comercializable: 0 | 1;
  tasaPorcentaje: number; // 2.5 = 2,5 %
};

export type Archivo = {
  rnemp: number;
  empresa: string;
  periodo: number;
  lineas: string[];
  contenido: string;
  nombre: string;
};

export const LARGO_NOMBRE_PLAN = 50;

/** Identifica un plan entre meses: RNEMP + nombre tal cual viene en el Excel. */
export const clavePlan = (rnemp: number, plan: string) => `${rnemp}|${plan}`;

/** Planes distintos de los bloques, en el orden en que aparecen. */
export function planesDe(bloques: Bloque[]): { clave: string; rnemp: number; empresa: string; plan: string }[] {
  const vistos = new Map<string, { clave: string; rnemp: number; empresa: string; plan: string }>();
  for (const b of bloques)
    for (const p of b.precios) {
      const clave = clavePlan(b.rnemp, p.plan);
      if (!vistos.has(clave)) vistos.set(clave, { clave, rnemp: b.rnemp, empresa: b.empresa, plan: p.plan });
    }
  return [...vistos.values()];
}

/**
 * Lo que muestra la pantalla: errores y avisos de la lectura más los del
 * armado. Si hay CUALQUIER error (también de lectura, por ejemplo una solapa
 * sin RNEMP o un precio vacío), no hay archivos: nunca se ofrece un CSV
 * incompleto mientras hay errores en pantalla.
 */
export function resultadoFinal(
  lectura: { bloques: Bloque[]; hallazgos: Hallazgo[] },
  datos: Record<string, DatosPlan | undefined>,
  opciones: { periodoEsperado?: number } = {},
): { archivos: Archivo[]; hallazgos: Hallazgo[] } {
  const armado = armarArchivos(lectura.bloques, datos, opciones);
  const hallazgos = [...lectura.hallazgos, ...armado.hallazgos];
  const hayErrores = hallazgos.some((h) => h.gravedad === "error");
  return { archivos: hayErrores ? [] : armado.archivos, hallazgos };
}

/** 2,5 % -> "0.025"; 0 -> "0"; 100 -> "1". Sin errores de coma flotante. */
export function formatearTasa(porcentaje: number): string {
  return String(Number((porcentaje / 100).toFixed(6)));
}

/**
 * Valor con 2 decimales, redondeando la mitad hacia arriba como lo muestra
 * Excel: 120000.555 -> "120000.56" (toFixed solo daría "120000.55", porque
 * en binario el número es 120000.55499...).
 */
export function dosDecimales(n: number): string {
  return Number(Math.round(Number(`${n}e2`)) + "e-2").toFixed(2);
}

/** Nombre del plan para la SSS: sin tildes, sin "|", guiones tipográficos a "-" y solo ASCII. */
const nombreSSS = (plan: string) =>
  sinTildes(plan.replace(/\|/g, " ").replace(/[\u2010-\u2015\u2212]/g, "-"))
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const pesos = (n: number) => `$ ${n.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const edades = (desde: number, hasta: number) => (hasta >= 100 ? `${desde} años o más` : `${desde} a ${hasta} años`);
const modalidadTexto = (m: 0 | 1) => (m === 1 ? "Directos" : "Desregulados");

/**
 * Arma un archivo por RNEMP. Si hay algún error, no devuelve archivos: así
 * nunca se descarga un CSV a medias.
 */
export function armarArchivos(
  bloques: Bloque[],
  datos: Record<string, DatosPlan | undefined>,
  opciones: { periodoEsperado?: number } = {},
): { archivos: Archivo[]; hallazgos: Hallazgo[] } {
  const hallazgos: Hallazgo[] = [];
  const error = (mensaje: string, donde?: string) => hallazgos.push({ gravedad: "error", mensaje, donde });
  const aviso = (mensaje: string, donde?: string) => hallazgos.push({ gravedad: "aviso", mensaje, donde });

  if (bloques.length === 0) {
    error("No hay precios para armar el archivo.");
    return { archivos: [], hallazgos };
  }

  // Datos por plan: tienen que estar todos y ser válidos.
  for (const p of planesDe(bloques)) {
    const d = datos[p.clave];
    if (!d) {
      error(`Faltan el tipo de plan, si es comercializable y la tasa de aumento de ${p.plan} (${p.empresa}).`);
      continue;
    }
    if (d.tipo !== "I" && d.tipo !== "P") error(`El tipo de plan de ${p.plan} tiene que ser Integral o Parcial.`);
    if (d.comercializable !== 0 && d.comercializable !== 1) error(`Falta indicar si ${p.plan} es comercializable.`);
    if (!Number.isFinite(d.tasaPorcentaje) || d.tasaPorcentaje < 0 || d.tasaPorcentaje > 100)
      error(`La tasa de aumento de ${p.plan} tiene que ser un porcentaje entre 0 y 100.`);
  }

  // Líneas, agrupadas por RNEMP en el orden en que aparecen.
  const porRnemp = new Map<number, { empresa: string; periodos: Set<number>; lineas: string[] }>();
  const claves = new Map<string, string>(); // clave del manual -> dónde apareció primero
  for (const b of bloques) {
    const donde = `${b.hoja}, fila ${b.fila}`;
    const grupo = porRnemp.get(b.rnemp) ?? { empresa: b.empresa, periodos: new Set<number>(), lineas: [] };
    porRnemp.set(b.rnemp, grupo);
    grupo.periodos.add(b.periodo);
    for (const p of b.precios) {
      const plan = nombreSSS(p.plan);
      if (!plan || plan.length > LARGO_NOMBRE_PLAN)
        error(`El nombre del plan "${p.plan}" tiene que tener entre 1 y ${LARGO_NOMBRE_PLAN} caracteres.`, donde);
      if (!(Number.isFinite(p.valor) && p.valor > 0))
        error(`El precio de ${p.plan}, ${edades(p.desde, p.hasta)}, tiene que ser mayor que 0.`, donde);
      if (!(Number.isInteger(p.desde) && Number.isInteger(p.hasta) && p.desde >= 0 && p.hasta <= 100 && p.desde <= p.hasta))
        error(`El rango de edad de ${p.plan} (${p.desde} a ${p.hasta}) tiene que estar entre 0 y 100, con "desde" menor o igual que "hasta".`, donde);
      if (!(Number.isInteger(b.capitas) && b.capitas >= 0)) error("La cantidad de cápitas tiene que ser un entero mayor o igual que 0.", donde);

      const d = datos[clavePlan(b.rnemp, p.plan)];
      if (!d) continue; // ya informado arriba
      for (const region of b.regiones) {
        const clave = [b.rnemp, b.periodo, plan, p.desde, region, d.tipo, d.comercializable, b.modalidad].join("|");
        const antes = claves.get(clave);
        if (antes) {
          error(
            `Línea repetida: ${p.plan}, ${edades(p.desde, p.hasta)}, ${region}, ${modalidadTexto(b.modalidad)}. La SSS no acepta dos líneas iguales (ya estaba en ${antes}).`,
            donde,
          );
          continue;
        }
        claves.set(clave, donde);
        grupo.lineas.push(
          [
            b.rnemp, b.periodo, "", plan, dosDecimales(p.valor), b.capitas, p.desde, p.hasta, region,
            d.tipo, d.comercializable, b.copago, formatearTasa(d.tasaPorcentaje), b.modalidad,
          ].join("|"),
        );
      }
    }
  }

  for (const [rnemp, g] of porRnemp)
    if (g.periodos.size > 1)
      error(`Los precios de RNEMP ${rnemp} tienen distintos períodos (${[...g.periodos].join(", ")}): tiene que ser uno solo.`);

  // Avisos: no bloquean, pero conviene revisarlos antes de presentar.
  if (opciones.periodoEsperado !== undefined) {
    const distintos = [...new Set(bloques.map((b) => b.periodo))].filter((p) => p !== opciones.periodoEsperado);
    for (const p of distintos)
      aviso(`El período del Excel es ${p} y el que corresponde presentar ahora es ${opciones.periodoEsperado}. Revisá que sea el Excel del mes correcto.`);
  }
  const directos = new Map<string, number>();
  for (const b of bloques) if (b.modalidad === 1) for (const p of b.precios) directos.set(`${b.rnemp}|${b.periodo}|${p.plan}|${p.desde}`, p.valor);
  const avisados = new Set<string>();
  for (const b of bloques)
    if (b.modalidad === 0)
      for (const p of b.precios) {
        const k = `${b.rnemp}|${b.periodo}|${p.plan}|${p.desde}`;
        const dir = directos.get(k);
        if (dir !== undefined && p.valor > dir && !avisados.has(k)) {
          avisados.add(k);
          aviso(
            `En ${p.plan}, ${edades(p.desde, p.hasta)}, Desregulados (${pesos(p.valor)}) es más caro que Directos (${pesos(dir)}). Revisá si es un error del Excel.`,
            `${b.hoja}, fila ${b.fila + 3}`,
          );
        }
      }

  if (hallazgos.some((h) => h.gravedad === "error")) return { archivos: [], hallazgos };

  const archivos: Archivo[] = [...porRnemp].map(([rnemp, g]) => {
    const periodo = [...g.periodos][0];
    return {
      rnemp,
      empresa: g.empresa,
      periodo,
      lineas: g.lineas,
      contenido: g.lineas.join("\r\n"),
      nombre: `cuadro_tarifario_${rnemp}_${periodo}.csv`,
    };
  });
  return { archivos, hallazgos };
}
