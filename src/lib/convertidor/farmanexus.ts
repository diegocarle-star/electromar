// Convertidor Farmanexus -> Presmed (TXT de 158 caracteres por línea).
//
// La conversión (buildPresmedLine y sus auxiliares) es una copia FIEL del
// convertidor que hoy usa Laura (proyecto convertidor-farmanexus en Vercel):
// el TXT que sale de acá tiene que ser idéntico, byte por byte. No "mejorar"
// esa parte sin probar contra el original.
//
// Lo nuevo es `analizar()`: revisa cada fila y avisa cuando el convertidor
// original altera un dato sin decir nada (lo recorta, lo rellena con un valor
// por defecto o descarta la fila).
//
// Corre en el navegador: la planilla no se sube a ningún servidor.

/** La parte de SheetJS que usamos (se carga desde su CDN, igual que el original). */
export type SheetJS = {
  read: (data: Uint8Array, opts: { type: "array"; cellDates: boolean }) => {
    SheetNames: string[];
    Sheets: Record<string, unknown>;
  };
  utils: {
    sheet_to_json: (sheet: unknown, opts: { raw: boolean; defval: string }) => Record<string, unknown>[];
  };
  SSF: { parse_date_code: (n: number) => { d: number; m: number; y: number } };
};

type Fila = Record<string, unknown>;
export type FormatoFecha = "DD/MM/YYYY" | "YYYY-MM-DD";

export const LARGO_LINEA = 158;

// Columnas obligatorias: para cada campo alcanza con que exista una de las listadas.
export const REQUIRED_COLUMNS = [
  { campo: "Documento del afiliado", cols: ["AfiliadoDocumento", "NumDoc", "NroDocumento"] },
  { campo: "Fecha de venta", cols: ["FechaVentaDespacho", "FechaVenta"] },
  { campo: "Fecha de prescripción", cols: ["FechaPrescripcion"] },
  { campo: "Número de ticket", cols: ["DespachoId", "Ticket"] },
  { campo: "Matrícula del médico", cols: ["MedicoMatricula", "Matricula"] },
  { campo: "Nombre del médico", cols: ["MedicoApellidoNombre", "Medico"] },
  { campo: "Total de la receta", cols: ["PVP_Total", "Total"] },
  { campo: "Código de producto", cols: ["Registro", "Alfabeta"] },
  { campo: "Precio unitario", cols: ["ImportePVP_Unitario", "PrecioUnitario"] },
  { campo: "Porcentaje de cobertura", cols: ["PorcentajeObraSocial", "Porcentaje"] },
  { campo: "Cantidad", cols: ["Envases", "Cantidad"] },
  { campo: "Código de farmacia", cols: ["FarmaciaId", "Farmacia"] },
];

// =====================================================================
// Copia fiel del original (no cambiar sin volver a probar la equivalencia)
// =====================================================================

export function normalizeKeys(row: Fila): Fila {
  const out: Fila = {};
  for (const [k, v] of Object.entries(row)) {
    const key = String(k).replace(/^﻿/, "").trim();
    if (!(key in out) || out[key] === "") out[key] = v;
  }
  return out;
}

export function findMissingColumns(rows: Fila[]) {
  const headers = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => headers.add(k)));
  return REQUIRED_COLUMNS.filter((req) => !req.cols.some((c) => headers.has(c)));
}

function cleanAscii(val: unknown) {
  return String(val ?? "")
    .replace(/Ñ/g, "N")
    .replace(/ñ/g, "n")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7E]/g, "\x20");
}

function padLeft(val: unknown, len: number) {
  let s = cleanAscii(val).trim();
  if (s.length > len) s = s.slice(s.length - len);
  return s.padStart(len, "\x20");
}

function padRight(val: unknown, len: number) {
  let s = cleanAscii(val).trim();
  if (s.length > len) s = s.slice(0, len);
  return s.padEnd(len, "\x20");
}

export function parseLocaleNumber(val: unknown): number {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  let s = String(val ?? "").trim();
  if (!s) return 0;
  if (s.includes(".") && s.includes(",")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  const n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}

function parseExcelDate(XLSX: SheetJS, raw: unknown) {
  if (raw === undefined || raw === null || raw === "") {
    return { d: "01", m: "01", y: "2026" };
  }
  if (typeof raw === "number") {
    const dt = XLSX.SSF.parse_date_code(raw);
    return {
      d: String(dt.d).padStart(2, "0"),
      m: String(dt.m).padStart(2, "0"),
      y: String(dt.y),
    };
  }
  if (raw instanceof Date) {
    return {
      d: String(raw.getUTCDate()).padStart(2, "0"),
      m: String(raw.getUTCMonth() + 1).padStart(2, "0"),
      y: String(raw.getUTCFullYear()),
    };
  }
  const s = String(raw).trim();
  if (/^\d{8}$/.test(s)) {
    return { y: s.slice(0, 4), m: s.slice(4, 6), d: s.slice(6, 8) };
  }
  const parts = s.split(/[\/\-T\s]/);
  if (parts.length >= 3) {
    if (parts[0].length === 4) {
      return { y: parts[0], m: parts[1].padStart(2, "0"), d: parts[2].slice(0, 2).padStart(2, "0") };
    }
    return { d: parts[0].padStart(2, "0"), m: parts[1].padStart(2, "0"), y: parts[2].slice(0, 4) };
  }
  return { d: "01", m: "01", y: "2026" };
}

function formatDate10(XLSX: SheetJS, raw: unknown, fmt: FormatoFecha) {
  const { d, m, y } = parseExcelDate(XLSX, raw);
  if (fmt === "YYYY-MM-DD") return `${y}-${m}-${d}`;
  return `${d}/${m}/${y}`;
}

function formatDec9(numVal: unknown) {
  const n = parseLocaleNumber(numVal);
  const fixed = n.toFixed(2);
  if (fixed.length > 9) return fixed.slice(0, 9);
  return fixed.padStart(9, "\x20");
}

function onlyDigits(val: unknown) {
  return String(val ?? "").replace(/\D/g, "");
}

export function buildPresmedLine(XLSX: SheetJS, row: Fila, dateFmt: FormatoFecha) {
  const dni = onlyDigits(row["AfiliadoDocumento"] ?? row["NumDoc"] ?? row["NroDocumento"] ?? "");
  const contra = onlyDigits(row["AfiliadoNumero"] ?? row["Contrato"] ?? "") || dni;
  const inte = onlyDigits(row["Integrante"] ?? "01").slice(-2).padStart(2, "0") || "01";
  const fVenta = formatDate10(XLSX, row["FechaVentaDespacho"] ?? row["FechaVenta"], dateFmt);
  const fPresc = formatDate10(XLSX, row["FechaPrescripcion"] ?? row["FechaVentaDespacho"], dateFmt);
  const ticket = onlyDigits(row["DespachoId"] ?? row["Ticket"] ?? "");
  const tipoRec = "C";
  const trata = "N";
  const matri = onlyDigits(row["MedicoMatricula"] ?? row["Matricula"] ?? "");
  const tipoMatri = "N";
  const medico = cleanAscii(row["MedicoApellidoNombre"] ?? row["Medico"] ?? "SIN NOMBRE").trim().toUpperCase();
  const receTotal = formatDec9(row["PVP_Total"] ?? row["Total"] ?? 0);
  const produ = onlyDigits(row["Registro"] ?? row["Alfabeta"] ?? "");
  const pvpUnit = Math.round(
    parseLocaleNumber(row["ImportePVP_Unitario"] ?? row["PrecioUnitario"] ?? row["PVP_Total"] ?? 0),
  );
  const produPrecio = padLeft(String(pvpUnit), 6);
  const dtoVal = Math.round(parseLocaleNumber(row["PorcentajeObraSocial"] ?? row["Porcentaje"] ?? 40));
  const dtoApli = padLeft(String(dtoVal), 3);
  const cantiVal = Math.round(parseLocaleNumber(row["Envases"] ?? row["Cantidad"] ?? 1));
  const canti = padLeft(String(cantiVal), 2);
  const farma = onlyDigits(row["FarmaciaId"] ?? row["Farmacia"] ?? "");
  const gap = "\x20\x20";

  return (
    padRight(contra, 20) +
    padRight(inte, 2) +
    padRight(fVenta, 10) +
    padRight(fPresc, 10) +
    padLeft(ticket, 9) +
    padRight(tipoRec, 1) +
    padRight(trata, 1) +
    padLeft(matri, 6) +
    padRight(tipoMatri, 1) +
    padRight(medico, 50) +
    receTotal +
    padLeft(produ, 10) +
    produPrecio +
    dtoApli +
    canti +
    padLeft(farma, 5) +
    gap +
    padLeft(dni, 11)
  );
}

/** Filtro del original: solo filas con documento y código de farmacia. */
export function esFilaValida(r: Fila) {
  const dni = onlyDigits(r["AfiliadoDocumento"] ?? r["NumDoc"] ?? r["NroDocumento"] ?? "");
  const farma = onlyDigits(r["FarmaciaId"] ?? r["Farmacia"] ?? "");
  return dni.length > 0 && farma.length > 0;
}

// =====================================================================
// Lectura del archivo
// =====================================================================

export type Lectura =
  | { ok: false; error: string }
  | { ok: true; hoja: string; filas: Fila[] };

export function leerPlanilla(XLSX: SheetJS, data: Uint8Array): Lectura {
  try {
    // cellDates: false: fechas como número de serie, sin corrimiento de huso horario (igual que el original).
    const wb = XLSX.read(data, { type: "array", cellDates: false });
    const hoja = wb.SheetNames.includes("Base") ? "Base" : wb.SheetNames[0];
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[hoja], { raw: true, defval: "" }).map(normalizeKeys);
    const faltan = findMissingColumns(filas);
    if (faltan.length > 0) {
      return {
        ok: false,
        error:
          "Faltan columnas obligatorias en el Excel: " +
          faltan.map((m) => `${m.campo} (${m.cols[0]})`).join(", ") +
          ".",
      };
    }
    return { ok: true, hoja, filas };
  } catch (e) {
    return { ok: false, error: `No se pudo leer el archivo (${(e as Error).message}).` };
  }
}

// =====================================================================
// Análisis (lo nuevo)
// =====================================================================

export type Gravedad = "error" | "aviso";

export type Hallazgo = {
  gravedad: Gravedad;
  regla: string; // título corto del problema
  detalle: string; // qué hace el convertidor con ese dato
  filas: number[]; // número de fila en el Excel (1 = encabezado)
  tickets: string[]; // para ubicar la receta sin mostrar datos del afiliado
};

export type Resumen = {
  hoja: string;
  filasLeidas: number;
  lineas: number;
  descartadas: number;
  tickets: number;
  farmacias: number;
  desde: string | null; // fecha de venta mínima (AAAA-MM-DD)
  hasta: string | null;
};

export type Resultado = {
  txt: string;
  lineas: string[];
  resumen: Resumen;
  hallazgos: Hallazgo[];
  errores: number;
  avisos: number;
};

/** Primer valor no nulo, como el operador ?? encadenado del original. */
const primero = (r: Fila, cols: string[]) => {
  for (const c of cols) if (r[c] !== undefined && r[c] !== null) return r[c];
  return undefined;
};
const vacio = (v: unknown) => v === undefined || v === null || String(v).trim() === "";

function fechaReconocida(raw: unknown) {
  if (vacio(raw)) return false;
  if (typeof raw === "number" || raw instanceof Date) return true;
  const s = String(raw).trim();
  return /^\d{8}$/.test(s) || s.split(/[\/\-T\s]/).length >= 3;
}

export function convertir(XLSX: SheetJS, lectura: { hoja: string; filas: Fila[] }, fmt: FormatoFecha): Resultado {
  const reglas = new Map<string, Hallazgo>();
  const anotar = (g: Gravedad, regla: string, detalle: string, fila: number, ticket: string) => {
    const h = reglas.get(regla) ?? { gravedad: g, regla, detalle, filas: [], tickets: [] };
    h.filas.push(fila);
    if (ticket && !h.tickets.includes(ticket)) h.tickets.push(ticket);
    reglas.set(regla, h);
  };

  const lineas: string[] = [];
  const tickets = new Set<string>();
  const farmacias = new Set<string>();
  const vistas = new Map<string, number>();
  let descartadas = 0;
  let desde: string | null = null;
  let hasta: string | null = null;

  lectura.filas.forEach((r, i) => {
    const fila = i + 2; // +1 por el encabezado, +1 porque Excel cuenta desde 1
    const ticket = onlyDigits(primero(r, ["DespachoId", "Ticket"]));

    if (!esFilaValida(r)) {
      descartadas++;
      anotar(
        "aviso",
        "Fila sin documento o sin código de farmacia",
        "El convertidor la deja afuera del TXT sin avisar. Si era una receta real, no se va a importar.",
        fila,
        ticket,
      );
      return;
    }

    const linea = buildPresmedLine(XLSX, r, fmt);
    lineas.push(linea);
    tickets.add(ticket);
    farmacias.add(onlyDigits(primero(r, ["FarmaciaId", "Farmacia"])));

    // ---- Datos que no entran en su lugar y se recortan: cambian el valor ----
    const total = parseLocaleNumber(primero(r, ["PVP_Total", "Total"]) ?? 0);
    if (total.toFixed(2).length > 9) {
      anotar("error", "Total de la receta demasiado grande", "No entra en 9 caracteres: el convertidor lo corta y el importe queda mal.", fila, ticket);
    }
    if (total < 0) anotar("aviso", "Total de la receta negativo", "Se pasa con signo menos. Revisar si es una nota de crédito.", fila, ticket);

    const precio = Math.round(parseLocaleNumber(primero(r, ["ImportePVP_Unitario", "PrecioUnitario", "PVP_Total"]) ?? 0));
    if (String(precio).length > 6) {
      anotar("error", "Precio unitario demasiado grande", "No entra en 6 dígitos: se conservan solo los últimos y el precio queda mal.", fila, ticket);
    }

    const farma = onlyDigits(primero(r, ["FarmaciaId", "Farmacia"]));
    if (farma.length > 5) {
      anotar("error", "Código de farmacia de más de 5 dígitos", "Se conservan solo los últimos 5: la receta quedaría asignada a otra farmacia.", fila, ticket);
    }

    const cant = Math.round(parseLocaleNumber(primero(r, ["Envases", "Cantidad"]) ?? 1));
    if (String(cant).length > 2) {
      anotar("error", "Cantidad de envases de 3 dígitos o más", "Solo entran 2 dígitos: la cantidad queda mal.", fila, ticket);
    } else if (cant <= 0) {
      anotar("aviso", "Cantidad de envases vacía o cero", "Se pasa como 0.", fila, ticket);
    }

    const dni = onlyDigits(primero(r, ["AfiliadoDocumento", "NumDoc", "NroDocumento"]));
    if (dni.length > 11) {
      anotar("error", "Documento del afiliado de más de 11 dígitos", "Se conservan solo los últimos 11.", fila, ticket);
    }

    if (ticket.length > 9) {
      anotar("error", "Número de ticket de más de 9 dígitos", "Se conservan solo los últimos 9: el ticket cambia.", fila, ticket);
    } else if (!ticket) {
      anotar("aviso", "Ticket vacío", "La receta va sin número de ticket.", fila, ticket);
    }

    const matri = onlyDigits(primero(r, ["MedicoMatricula", "Matricula"]));
    if (matri.length > 6) {
      anotar("aviso", "Matrícula de más de 6 dígitos", "Se conservan solo los últimos 6 (también se sacan barras y letras).", fila, ticket);
    } else if (!matri) {
      anotar("aviso", "Matrícula vacía", "La receta va sin matrícula del médico.", fila, ticket);
    }

    const produ = onlyDigits(primero(r, ["Registro", "Alfabeta"]));
    if (produ.length > 10) {
      anotar("error", "Código de producto de más de 10 dígitos", "Se conservan solo los últimos 10.", fila, ticket);
    } else if (!produ) {
      anotar("aviso", "Código de producto vacío", "La línea va sin producto.", fila, ticket);
    }

    // ---- Valores que se completan solos ----
    const fv = primero(r, ["FechaVentaDespacho", "FechaVenta"]);
    if (!fechaReconocida(fv)) {
      anotar("aviso", "Fecha de venta vacía o no reconocida", "El convertidor pone 01/01/2026.", fila, ticket);
    }
    const fp = primero(r, ["FechaPrescripcion", "FechaVentaDespacho"]);
    if (!fechaReconocida(fp)) {
      anotar("aviso", "Fecha de prescripción vacía o no reconocida", "El convertidor pone 01/01/2026 (no usa la fecha de venta).", fila, ticket);
    }

    const pct = parseLocaleNumber(primero(r, ["PorcentajeObraSocial", "Porcentaje"]) ?? 40);
    if (vacio(primero(r, ["PorcentajeObraSocial", "Porcentaje"]))) {
      anotar("aviso", "Porcentaje de cobertura vacío", "Se pasa como 0 %.", fila, ticket);
    } else if (pct < 0 || pct > 100) {
      anotar("aviso", "Porcentaje de cobertura fuera de 0 a 100", "Revisar el dato de origen.", fila, ticket);
    }

    const medico = cleanAscii(primero(r, ["MedicoApellidoNombre", "Medico"]) ?? "").trim();
    if (!medico) anotar("aviso", "Nombre del médico vacío", "Va en blanco.", fila, ticket);
    else if (medico.length > 50) anotar("aviso", "Nombre del médico de más de 50 letras", "Se corta en 50.", fila, ticket);

    // ---- Posibles duplicados: mismo ticket y mismo producto ----
    const clave = `${ticket}|${produ}`;
    if (ticket && vistas.has(clave)) {
      anotar("aviso", "Posible línea duplicada", "Mismo ticket y mismo producto que otra fila. Puede ser correcto (dos líneas del mismo producto) o un duplicado.", fila, ticket);
    }
    vistas.set(clave, fila);

    // ---- Rango de fechas de venta (para el resumen) ----
    if (fechaReconocida(fv)) {
      const iso = formatDate10(XLSX, fv, "YYYY-MM-DD");
      if (!desde || iso < desde) desde = iso;
      if (!hasta || iso > hasta) hasta = iso;
    }
  });

  // Control final del original: todas las líneas de 158 caracteres.
  const largas = lineas.filter((l) => l.length !== LARGO_LINEA).length;
  if (largas > 0) {
    reglas.set("largo", {
      gravedad: "error",
      regla: `${largas} líneas no tienen ${LARGO_LINEA} caracteres`,
      detalle: "Presmed rechazaría el archivo.",
      filas: [],
      tickets: [],
    });
  }

  const hallazgos = [...reglas.values()].sort((a, b) =>
    a.gravedad === b.gravedad ? b.filas.length - a.filas.length : a.gravedad === "error" ? -1 : 1,
  );
  const errores = hallazgos.filter((h) => h.gravedad === "error").reduce((n, h) => n + Math.max(h.filas.length, 1), 0);
  const avisos = hallazgos.filter((h) => h.gravedad === "aviso").reduce((n, h) => n + h.filas.length, 0);

  return {
    // Fin de línea LF y sin salto final, igual que el original.
    txt: largas > 0 ? "" : lineas.join("\n"),
    lineas,
    resumen: {
      hoja: lectura.hoja,
      filasLeidas: lectura.filas.length,
      lineas: lineas.length,
      descartadas,
      tickets: tickets.size,
      farmacias: farmacias.size,
      desde,
      hasta,
    },
    hallazgos,
    errores,
    avisos,
  };
}

/** Nombre de archivo del original: farmanexus_DD-MM-AAAA.txt (fecha de esta computadora). */
export function nombreArchivo(hoy = new Date()) {
  const dd = String(hoy.getDate()).padStart(2, "0");
  const mm = String(hoy.getMonth() + 1).padStart(2, "0");
  return `farmanexus_${dd}-${mm}-${hoy.getFullYear()}.txt`;
}
