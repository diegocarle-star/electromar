// Parseadores puros para el Excel de cotizaciones (SheetJS raw: true o texto).
// Incluye hash determinista sin PII para importacion_clave.
import { esFecha } from "../cronicidad";
import { interpretarDni } from "../importar/fila";
import { acotar, celdaATexto, clave, compactar } from "../importar/texto";
import { esCuilValido, esDniValido, LIMITES } from "../validar";

const EXCEL_SERIAL_MIN = 36526; // 2000-01-01
const EXCEL_SERIAL_MAX = 73050; // 2099-12-31
const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30);
const PREFIJOS_CUIL_VALIDOS = new Set(["20", "23", "24", "27", "30", "33", "34"]);

const dos = (n: number) => String(n).padStart(2, "0");

export function parsearCuilDni(celda: unknown): { dni: string; cuil: string | null } | null {
  if (celda === null || celda === undefined) return null;
  let texto = "";
  if (typeof celda === "number") {
    if (!Number.isFinite(celda) || celda < 1_000_000) return null; // descarta seriales de fecha
    texto = String(Math.round(celda));
  } else if (typeof celda === "string") {
    texto = compactar(celda).replace(/\.0+$/, "").replace(/\D/g, "");
  } else {
    return null;
  }
  if (texto === "") return null;

  const estricto = interpretarDni(texto);
  if (estricto) return estricto;

  // Tolerancia para CUILs de 11 dígitos del Excel con prefijo válido cuyo dígito
  // verificador haya sido mal tipeado: toma el DNI sin guardar el CUIL inválido.
  if (texto.length === 11 && PREFIJOS_CUIL_VALIDOS.has(texto.slice(0, 2))) {
    const dni = texto.slice(2, 10).replace(/^0+/, "");
    if (esDniValido(dni)) {
      return { dni, cuil: esCuilValido(texto) ? texto : null };
    }
  }
  return null;
}

export function serialExcelAFecha(n: number): string | null {
  if (!Number.isFinite(n)) return null;
  const entero = Math.floor(n);
  if (entero < EXCEL_SERIAL_MIN || entero > EXCEL_SERIAL_MAX) return null;
  const d = new Date(EXCEL_EPOCH_UTC_MS + entero * 86_400_000);
  const iso = `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
  return esFecha(iso) && iso >= LIMITES.fechaMinima ? iso : null;
}

export type ResultadoFecha = {
  fecha: string | null;
  problema: "fecha_ilegible" | "fecha_futura" | null;
};

export function parsearFechaExcel(celda: unknown, hoy: string, anioRef?: number): ResultadoFecha {
  if (celda === null || celda === undefined) return { fecha: null, problema: null };

  let iso: string | null = null;
  if (typeof celda === "number") {
    iso = serialExcelAFecha(celda);
    if (!iso) return { fecha: null, problema: "fecha_ilegible" };
  } else if (typeof celda === "string") {
    const s = compactar(celda);
    if (s === "" || /^[-–—]+$/.test(s)) return { fecha: null, problema: null };

    const mIso = /^(\d{4})-(\d{2})-(\d{2})(?:[\sT].*)?$/.exec(s);
    const mCompleta = /(\d{1,2})\s*[/-]\s*(\d{1,2})\s*[/-]\s*(\d{2}|\d{4})(?!\d)/.exec(s);
    const mDiaMes = !mCompleta && anioRef ? /(\d{1,2})\s*[/-]\s*(\d{1,2})(?![\d/-])/.exec(s) : null;

    if (mIso) {
      iso = `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
    } else if (mCompleta) {
      const anio = mCompleta[3].length === 2 ? 2000 + Number(mCompleta[3]) : Number(mCompleta[3]);
      iso = `${anio}-${dos(Number(mCompleta[2]))}-${dos(Number(mCompleta[1]))}`;
    } else if (mDiaMes && anioRef) {
      iso = `${anioRef}-${dos(Number(mDiaMes[2]))}-${dos(Number(mDiaMes[1]))}`;
    } else {
      return { fecha: null, problema: /\d/.test(s) ? "fecha_ilegible" : null };
    }

    if (!esFecha(iso) || iso < LIMITES.fechaMinima) {
      return { fecha: null, problema: "fecha_ilegible" };
    }
  } else {
    return { fecha: null, problema: "fecha_ilegible" };
  }

  if (iso > hoy) return { fecha: null, problema: "fecha_futura" };
  return { fecha: iso, problema: null };
}

export type ResultadoMonto =
  | { estado: "vacio"; valor: null }
  | { estado: "no_cotiza"; valor: null }
  | { estado: "ok"; valor: number }
  | { estado: "invalido"; valor: null };

export function parsearMontoExcel(celda: unknown): ResultadoMonto {
  if (celda === null || celda === undefined) return { estado: "vacio", valor: null };
  if (typeof celda === "number") {
    const r = Math.round(celda * 100) / 100;
    if (!Number.isFinite(celda) || celda === 0) return { estado: "vacio", valor: null };
    if (r <= 0 || r >= 10_000_000_000) return { estado: "invalido", valor: null };
    return { estado: "ok", valor: r };
  }
  if (typeof celda !== "string") return { estado: "invalido", valor: null };

  const s = compactar(celda);
  if (s === "" || /^[-–—]+$/.test(s) || /^S\/D$/i.test(s)) return { estado: "vacio", valor: null };

  const c = clave(s);
  if (/^(NO\s*COTIZ\w*|S\/?C|SIN\s*STOCK|NO\s*TRABAJA|NO\s*DISPONE)/.test(c)) {
    return { estado: "no_cotiza", valor: null };
  }

  const limpio = s.replace(/^\s*(?:\$|ARS)\s*/i, "").replace(/\s+/g, "");
  if (!/^\d[\d.,]*$/.test(limpio)) return { estado: "invalido", valor: null };

  let numTexto = limpio;
  const dec = /[.,](\d{1,2})$/.exec(limpio);
  if (dec) {
    const idx = dec.index;
    const entera = limpio.slice(0, idx).replace(/[.,]/g, "");
    numTexto = `${entera}.${dec[1]}`;
  } else {
    numTexto = limpio.replace(/[.,]/g, "");
  }

  const num = Number(numTexto);
  const r = Math.round(num * 100) / 100;
  if (!Number.isFinite(num) || r <= 0 || r >= 10_000_000_000) {
    return { estado: "invalido", valor: null };
  }
  return { estado: "ok", valor: r };
}

export function parsearCantidad(celda: unknown): { valor: number | null; aclaracion: string | null } {
  if (typeof celda === "number") {
    const n = Math.round(celda * 100) / 100;
    return Number.isFinite(n) && n > 0 && n <= 10000 ? { valor: n, aclaracion: null } : { valor: null, aclaracion: String(celda) };
  }
  const s = compactar(celdaATexto(celda));
  if (s === "") return { valor: null, aclaracion: null };
  const m = /^(\d+(?:[.,]\d{1,2})?)\b(.*)$/.exec(s);
  if (m && !/^\s*%/.test(m[2])) {
    const n = Math.round(Number(m[1].replace(",", ".")) * 100) / 100;
    if (Number.isFinite(n) && n > 0 && n <= 10000) {
      return { valor: n, aclaracion: compactar(m[2]) !== "" ? s : null };
    }
  }
  return { valor: null, aclaracion: s };
}

export function parsearCantidadAutorizada(celda: unknown): { valor: number | null; aclaracion: string | null } {
  if (typeof celda === "number") {
    const n = Math.round(celda * 100) / 100;
    return Number.isFinite(n) && n > 0 && n <= 10000 ? { valor: n, aclaracion: null } : { valor: null, aclaracion: String(celda) };
  }
  const s = compactar(celdaATexto(celda));
  if (s === "") return { valor: null, aclaracion: null };
  if (/^\d+(?:[.,]\d{1,2})?$/.test(s)) {
    const n = Math.round(Number(s.replace(",", ".")) * 100) / 100;
    if (Number.isFinite(n) && n > 0 && n <= 10000) return { valor: n, aclaracion: null };
  }
  return { valor: null, aclaracion: s };
}

// Hash FNV-1a doble de 64+64 bits en hex (32 chars) sin PII para idempotencia.
function fnv1a32(texto: string, semilla: number): string {
  let h = semilla >>> 0;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function hashClaveImportacion(
  hoja: string,
  dni: string,
  fechaBase: string,
  medicacion: string,
  ocurrencia: number,
): string {
  const payload = `${hoja}|${dni}|${fechaBase}|${clave(medicacion)}|${ocurrencia}`;
  return `imp:${fnv1a32(payload, 0x811c9dc5)}${fnv1a32(`b:${payload}`, 0x9e3779b9)}${fnv1a32(`c:${payload}`, 0x85ebca6b)}${fnv1a32(`d:${payload}`, 0xc2b2ae35)}`;
}

export function recortarTextoLinea(celda: unknown, max: number): { texto: string | null; recortado: boolean; original: string | null } {
  const s = compactar(celdaATexto(celda));
  if (s === "") return { texto: null, recortado: false, original: null };
  const r = acotar(s, max);
  return { texto: r.texto, recortado: r.recortado, original: s };
}
