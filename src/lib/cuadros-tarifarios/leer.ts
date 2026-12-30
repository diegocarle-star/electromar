// Lectura del Excel de precios (solapas BIENESTAR, EMINENTE, ...) para armar
// los Cuadros Tarifarios de la SSS.
//
// Armado que se espera en cada solapa (el de "PRECIOS ... DICIEMBRE 2026"):
//   [empresa en la columna B, terminada en "S.A"]
//   Nomina Directos - Vigencia Diciembre 2026      <- empieza un bloque
//   DETALLE | Plan X | Plan X | ...                 <- plan de cada columna
//           | De 1 a 29 años | ... | Mayor de 60    <- rangos de edad
//   Individual | 92669,28 | ...                     <- precios
//   (el mismo bloque para Desregulados)
//   Buenos Aires, CABA, Córdoba                     <- pie: provincias
//   Coseguro: SI
//   Capitas: 0
//   RNEMP 117252                                    <- cierra el pie
// El pie vale para todos los bloques que tiene arriba desde el pie anterior.
// Si algo no está, se informa con la solapa y la fila: nunca se inventa.

import type { Bloque, Celda, Hallazgo, Hoja, Modalidad, Precio } from "./tipos";

/** Cómo sale CABA en el archivo. Pregunta abierta: no sabemos cómo la escribe la SSS. */
export const NOMBRE_CABA = "CIUDAD AUTONOMA DE BUENOS AIRES";

/** Las 23 provincias más CABA, en mayúsculas y sin tildes (como en el manual de la SSS). */
export const PROVINCIAS = [
  "BUENOS AIRES", "CATAMARCA", "CHACO", "CHUBUT", "CORDOBA", "CORRIENTES", "ENTRE RIOS", "FORMOSA",
  "JUJUY", "LA PAMPA", "LA RIOJA", "MENDOZA", "MISIONES", "NEUQUEN", "RIO NEGRO", "SALTA", "SAN JUAN",
  "SAN LUIS", "SANTA CRUZ", "SANTA FE", "SANTIAGO DEL ESTERO", "TIERRA DEL FUEGO", "TUCUMAN", NOMBRE_CABA,
];

const ALIAS_CABA = ["CABA", "C.A.B.A.", "CAPITAL FEDERAL", "CIUDAD DE BUENOS AIRES", "CIUDAD AUTONOMA DE BUENOS AIRES"];

const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

/** Saca tildes y espacios de más. */
export const sinTildes = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

const texto = (c: Celda | undefined) => (c === null || c === undefined ? "" : String(c).trim());

const RE_MES_ANIO = new RegExp(
  `\\b(${Object.keys(MESES).join("|")})\\s*(?:de(?:l)?\\s+|[/\\-]\\s*|\\s+)(\\d{4})\\b`,
  "i",
);

/**
 * "Nomina Directos - Vigencia Diciembre 2026" -> 202612.
 * También acepta "Diciembre de 2026", "Diciembre/2026", "12/2026", "01/12/2026",
 * "202612" o sin la palabra "Vigencia". Null si el mes o el año no se entienden.
 */
export function parsearPeriodo(t: string): number | null {
  const s = sinTildes(t).toLowerCase();
  const mTexto = RE_MES_ANIO.exec(s);
  if (mTexto) return Number(mTexto[2]) * 100 + MESES[mTexto[1]];
  const mNum = /\b(?:\d{1,2}[/-])?(\d{1,2})[/-](\d{4})\b/.exec(s);
  if (mNum) {
    const mes = Number(mNum[1]);
    if (mes >= 1 && mes <= 12) return Number(mNum[2]) * 100 + mes;
  }
  const mAaaamm = /\b(20\d{2})(0[1-9]|1[0-2])\b/.exec(s);
  if (mAaaamm) return Number(mAaaamm[1]) * 100 + Number(mAaaamm[2]);
  return null;
}

/** "De 1 a 29 años" -> 1..29; "Mayor de 60 años" -> 60..100. Null si no se entiende. */
export function parsearRango(t: string): { desde: number; hasta: number } | null {
  const s = sinTildes(t).toLowerCase();
  let m = /^de\s+(\d{1,3})\s+a\s+(\d{1,3})\b/.exec(s);
  if (m) return { desde: Number(m[1]), hasta: Number(m[2]) };
  m = /^mayor(?:es)?\s+de\s+(\d{1,3})\b/.exec(s);
  if (m) return { desde: Number(m[1]), hasta: 100 };
  m = /^hasta\s+(\d{1,3})\b/.exec(s);
  if (m) return { desde: 0, hasta: Number(m[1]) };
  return null;
}

/**
 * Precio: número de Excel o texto con coma o punto decimal ("92.669,28",
 * "$ 1.234,5", "1234.56"). Devuelve null si está vacío o no es un número:
 * nunca 0, para que un precio que falta no pase como gratis.
 */
export function parsearValor(c: Celda): number | null {
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  let s = texto(c).replace(/[\s$]/g, "");
  if (!s) return null;
  const coma = s.lastIndexOf(","), punto = s.lastIndexOf(".");
  if (coma >= 0 && punto >= 0) {
    s = coma > punto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (coma >= 0) {
    s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ""); // "120.000" son miles, no decimales
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** "Buenos Aires, CABA,Córdoba" o "Buenos Aires y CABA" -> una provincia por elemento. */
export function separarRegiones(t: string): string[] {
  return t.split(/\s*,\s*|\s+y\s+/i).map((x) => x.trim()).filter(Boolean);
}

/** Nombre de provincia en mayúsculas y sin tildes; null si no es una jurisdicción argentina. */
export function normalizarProvincia(t: string): string | null {
  const s = sinTildes(t).toUpperCase();
  if (ALIAS_CABA.includes(s)) return NOMBRE_CABA;
  if (s === "PROVINCIA DE BUENOS AIRES" || s === "PCIA. DE BUENOS AIRES") return "BUENOS AIRES";
  return PROVINCIAS.includes(s) ? s : null;
}

type Pie = { regiones?: string[]; copago?: 0 | 1; capitas?: number; filaPie?: number; provinciaMala?: boolean };

/** Lee todas las solapas. Los errores bloquean la descarga; vienen con solapa y fila. */
export function leerLibro(hojas: Hoja[]): { bloques: Bloque[]; hallazgos: Hallazgo[] } {
  const bloques: Bloque[] = [];
  const hallazgos: Hallazgo[] = [];
  if (hojas.length === 0) {
    hallazgos.push({ gravedad: "error", mensaje: "El archivo no tiene solapas." });
  }
  for (const hoja of hojas) leerHoja(hoja, bloques, hallazgos);
  return { bloques, hallazgos };
}

function leerHoja(hoja: Hoja, bloques: Bloque[], hallazgos: Hallazgo[]) {
  const filas = hoja.celdas;
  const donde = (i: number) => `${hoja.nombre}, fila ${i + 1}`;
  const error = (mensaje: string, i?: number) =>
    hallazgos.push({ gravedad: "error", mensaje, donde: i === undefined ? hoja.nombre : donde(i) });

  let empresa = "";
  // Bloques leídos que todavía esperan su pie (sin regiones, copago, cápitas ni RNEMP).
  let pendientes: Omit<Bloque, "regiones" | "copago" | "capitas" | "rnemp">[] = [];
  let pie: Pie = {};
  let encontrados = 0;

  const cerrarIncompleto = (i: number) => {
    if (pendientes.length === 0) return;
    error(`Falta la línea "RNEMP" al pie de los precios que empiezan en la fila ${pendientes[0].fila}.`, i);
    pendientes = [];
    pie = {};
  };

  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i] ?? [];
    const a = texto(fila[0]);
    const b = texto(fila[1]);

    // Fila de la empresa: "BIENESTAR SALUD S.A" (o S.A.U., S.A.S., S.R.L.) en la columna B.
    if (!a && /\b(?:S\.?\s?A\.?(?:\s?U\.?|\s?S\.?)?|S\.?\s?R\.?\s?L\.?)$/i.test(b)) {
      // Empresa nueva con precios todavía sin pie: ese grupo quedó sin RNEMP
      // (si no, tomaría el pie de la empresa siguiente).
      cerrarIncompleto(i);
      empresa = b;
      continue;
    }

    // Empieza un bloque.
    const mod = /n[oó]mina\s+(directos|desregulados)/i.exec(a);
    if (mod) {
      // Si había un pie a medio leer, el grupo anterior quedó sin RNEMP.
      if (pie.filaPie !== undefined) cerrarIncompleto(i);
      encontrados++;
      const { precios: leido, fin } = leerBloque(filas, i, error);
      if (leido) {
        const periodo = parsearPeriodo(a);
        if (periodo === null) error(`No se entiende el mes y año de vigencia en "${a}".`, i);
        else if (!empresa) error("No se encontró el nombre de la empresa arriba de los precios.", i);
        else
          pendientes.push({
            hoja: hoja.nombre,
            fila: i + 1,
            empresa,
            modalidad: (mod[1].toLowerCase() === "directos" ? 1 : 0) as Modalidad,
            periodo,
            precios: leido,
          });
      }
      i = fin; // sigue después de la fila Individual
      continue;
    }

    if (!a) continue;

    // Líneas del pie (el valor puede estar en la misma celda A o en la celda B de al lado).
    if (/^coseguro\b/i.test(a)) {
      pie.filaPie ??= i;
      const resto = a.replace(/^coseguro\s*:?\s*/i, "").trim() || b;
      const v = sinTildes(resto).toUpperCase();
      if (v === "SI") pie.copago = 1;
      else if (v === "NO") pie.copago = 0;
      else error(`Coseguro tiene que decir SI o NO, y dice "${b && !a.replace(/^coseguro\s*:?\s*/i, "").trim() ? `${a} ${b}` : a}".`, i);
      continue;
    }
    if (/^c[aá]pitas\b/i.test(a)) {
      pie.filaPie ??= i;
      const resto = a.replace(/^c[aá]pitas\s*:?\s*/i, "").trim() || b;
      const m = /^(\d+)$/.exec(resto);
      if (m) pie.capitas = Number(m[1]);
      else error(`Cápitas tiene que ser un número entero, y dice "${b && !a.replace(/^c[aá]pitas\s*:?\s*/i, "").trim() ? `${a} ${b}` : a}".`, i);
      continue;
    }
    if (/^rnemp\b/i.test(a)) {
      const resto = a.replace(/^rnemp\s*:?\s*/i, "").trim() || b;
      const m = /^(\d+)$/.exec(resto);
      if (pendientes.length === 0) {
        if (!m) error(`RNEMP ilegible: "${a}".`, i);
        pie = {};
        continue;
      }
      const faltan: string[] = [];
      if (!m) faltan.push("el número de RNEMP");
      if (!pie.regiones) faltan.push("las provincias");
      if (pie.copago === undefined) faltan.push("la línea Coseguro");
      if (pie.capitas === undefined) faltan.push("la línea Capitas");
      if (faltan.length) {
        error(`Al pie de los precios que empiezan en la fila ${pendientes[0].fila} falta ${faltan.join(", ")}.`, i);
      } else if (pie.provinciaMala) {
        // Ya se informó la provincia desconocida: esos precios no se usan con provincias de menos.
      } else {
        for (const p of pendientes) {
          bloques.push({ ...p, regiones: pie.regiones!, copago: pie.copago!, capitas: pie.capitas!, rnemp: Number(m![1]) });
        }
      }
      pendientes = [];
      pie = {};
      continue;
    }

    // Cualquier otro texto con bloques esperando su pie: la línea de provincias.
    if (pendientes.length > 0 && !pie.regiones) {
      pie.filaPie ??= i;
      const nombres = separarRegiones(a);
      const regiones: string[] = [];
      for (const n of nombres) {
        const p = normalizarProvincia(n);
        if (p === null) {
          error(`"${n}" no es una provincia argentina.`, i);
          pie.provinciaMala = true;
        } else if (!regiones.includes(p)) regiones.push(p);
      }
      pie.regiones = regiones;
    }
  }

  if (pendientes.length > 0) cerrarIncompleto(filas.length - 1);
  if (encontrados === 0) error(`La solapa ${hoja.nombre} no tiene precios ("Nomina Directos" o "Nomina Desregulados").`);
}

const filaVacia = (f: Celda[] | undefined) => !f || f.every((c) => texto(c) === "");

/** Índice de la siguiente fila con algo escrito después de `i` (o filas.length). */
function siguienteConDatos(filas: Celda[][], i: number): number {
  let j = i + 1;
  while (j < filas.length && filaVacia(filas[j])) j++;
  return j;
}

const letra = (col: number) => String.fromCharCode(65 + col);

/**
 * Lee DETALLE, rangos e Individual debajo del título de un bloque (salteando
 * filas vacías en el medio). Devuelve los precios (null si hay errores) y el
 * índice de la última fila del bloque, para seguir leyendo desde ahí.
 */
function leerBloque(
  filas: Celda[][],
  i: number,
  error: (m: string, i?: number) => void,
): { precios: Precio[] | null; fin: number } {
  const iDetalle = siguienteConDatos(filas, i);
  const detalle = filas[iDetalle] ?? [];
  if (sinTildes(texto(detalle[0])).toUpperCase() !== "DETALLE") {
    error('Debajo del título tiene que estar la fila "DETALLE" con los planes.', Math.min(iDetalle, filas.length - 1));
    return { precios: null, fin: i };
  }
  const iRangos = siguienteConDatos(filas, iDetalle);
  const iIndividual = siguienteConDatos(filas, iRangos);
  const rangos = filas[iRangos] ?? [];
  const individual = filas[iIndividual] ?? [];
  if (sinTildes(texto(individual[0])).toLowerCase() !== "individual") {
    error('Falta la fila "Individual" con los precios.', Math.min(iIndividual, filas.length - 1));
    return { precios: null, fin: iDetalle };
  }
  const precios: Precio[] = [];
  let ok = true;
  const columnas = Math.max(detalle.length, rangos.length, individual.length);
  for (let col = 1; col < columnas; col++) {
    const plan = texto(detalle[col]);
    const rangoTexto = texto(rangos[col]);
    const valorCelda = individual[col] ?? null;
    if (!plan) {
      // Un precio o un rango sin plan arriba: no se saltea en silencio.
      if (rangoTexto || texto(valorCelda)) {
        error(`La columna ${letra(col)} tiene rango o precio pero no tiene el nombre del plan en la fila DETALLE.`, iDetalle);
        ok = false;
      }
      continue;
    }
    const rango = parsearRango(rangoTexto);
    const valor = parsearValor(valorCelda);
    if (!rango) {
      error(`No se entiende el rango de edad "${rangoTexto}" de ${plan}.`, iRangos);
      ok = false;
    }
    if (valor === null) {
      error(`Falta el precio de ${plan}, ${rangoTexto || "sin rango"}.`, iIndividual);
      ok = false;
    }
    if (rango && valor !== null) precios.push({ plan, desde: rango.desde, hasta: rango.hasta, valor });
  }
  if (ok && precios.length === 0) {
    error("La fila DETALLE no tiene planes.", iDetalle);
    return { precios: null, fin: iIndividual };
  }
  return { precios: ok ? precios : null, fin: iIndividual };
}
