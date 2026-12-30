// Funciones puras de normalización de texto, CUIT, provincia, red y entidades.

/** Limpia espacios y convierte valores vacíos o marcadores de "sin dato" a null. */
export function limpiarCelda(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor).replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  return texto.length > 0 ? texto : null;
}

/** Minúsculas, sin tildes y con espacios simples (para comparar y buscar). */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Normaliza encabezados de Excel: sin tildes, minúsculas, sin saltos de línea. */
export function normalizarEncabezado(valor: unknown): string {
  return normalizarTexto(String(valor ?? "").replace(/\r?\n/g, " "));
}

/** Verdadero si una celda representa explícitamente "NO" o ausencia de valor. */
export function esNoOVacio(valor: string | null): boolean {
  if (!valor) return true;
  const norm = normalizarTexto(valor);
  return norm === "no" || norm === "-" || norm === "n/a" || norm === "s/d" || norm === "sin dato";
}

/** Formatea CUIT a XX-XXXXXXXX-X cuando tiene 11 dígitos; conserva solo-dígitos para búsqueda. */
export function normalizarCuit(valor: unknown): { cuit: string | null; cuitDigitos: string | null } {
  const limpio = limpiarCelda(valor);
  if (!limpio || esNoOVacio(limpio)) return { cuit: null, cuitDigitos: null };
  const digitos = limpio.replace(/\D/g, "");
  if (digitos.length === 11) {
    return {
      cuit: `${digitos.slice(0, 2)}-${digitos.slice(2, 10)}-${digitos.slice(10)}`,
      cuitDigitos: digitos,
    };
  }
  return {
    cuit: limpio,
    cuitDigitos: digitos.length > 0 ? digitos : null,
  };
}

const PROVINCIAS_CANONICAS: Record<string, string> = {
  caba: "Ciudad Autónoma de Buenos Aires",
  "capital federal": "Ciudad Autónoma de Buenos Aires",
  "ciudad autonoma de buenos aires": "Ciudad Autónoma de Buenos Aires",
  "ciudad automona de buenos aires": "Ciudad Autónoma de Buenos Aires",
  "buenos aires": "Buenos Aires",
  pba: "Buenos Aires",
  "provincia de buenos aires": "Buenos Aires",
  cordoba: "Córdoba",
  mendoza: "Mendoza",
  misiones: "Misiones",
  nacional: "Nacional",
  "santa fe": "Santa Fe",
  tucuman: "Tucumán",
  "entre rios": "Entre Ríos",
  neuquen: "Neuquén",
  "rio negro": "Río Negro",
  "san juan": "San Juan",
  "san luis": "San Luis",
  salta: "Salta",
  jujuy: "Jujuy",
  chaco: "Chaco",
  corrientes: "Corrientes",
  formosa: "Formosa",
  "la pampa": "La Pampa",
  "la rioja": "La Rioja",
  catamarca: "Catamarca",
  chubut: "Chubut",
  "santa cruz": "Santa Cruz",
  "tierra del fuego": "Tierra del Fuego",
  "santiago del estero": "Santiago del Estero",
};

function aTitulo(texto: string): string {
  return texto
    .toLowerCase()
    .split(" ")
    .map((p) => (p.length <= 2 ? p : p[0].toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Normaliza provincia corrigiendo errores de tipeo frecuentes y mayúsculas. */
export function normalizarProvincia(valor: unknown): string | null {
  const limpio = limpiarCelda(valor);
  if (!limpio || esNoOVacio(limpio)) return null;
  const clave = normalizarTexto(limpio);
  return PROVINCIAS_CANONICAS[clave] ?? aTitulo(limpio);
}

/** Normaliza nombre de red: limpio o null si está vacío / "NO". */
export function normalizarRed(valor: unknown): string | null {
  const limpio = limpiarCelda(valor);
  if (!limpio || esNoOVacio(limpio)) return null;
  return limpio;
}

/**
 * Deriva si un prestador atiende Bienestar Salud y/o Pensando Salud a partir
 * de una cadena única de planes (como viene en FECLIBA y ACLINOR).
 * Ej.: "EC-RG-P200" → ambas; "EC-MT750-RG750 -PS100 -PS200 -P300" → ambas.
 */
export function derivarEntidadesDesdePlanes(planesTexto: string | null): {
  tieneBienestar: boolean;
  tienePensando: boolean;
} {
  if (!planesTexto || esNoOVacio(planesTexto)) {
    return { tieneBienestar: false, tienePensando: false };
  }
  const u = planesTexto.toUpperCase();
  const tieneBienestar = /(?:^|[^A-Z0-9])(EC\d*|MT\d*|RG\d*)(?:$|[^A-Z0-9])/.test(u);
  const tienePensando = /(?:^|[^A-Z0-9])(PS\d*|P100|P200|P300)(?:$|[^A-Z0-9])/.test(u);
  return { tieneBienestar, tienePensando };
}

/** Extrae el primer número de un plazo de pago ("30", "30 y 45", "60") para ordenar. */
export function plazoNumerico(plazo: string | null): number {
  if (!plazo) return Number.POSITIVE_INFINITY;
  const m = /\d+/.exec(plazo);
  return m ? Number(m[0]) : Number.POSITIVE_INFINITY;
}

/** Interpreta la marca opcional "publica en cartilla" (default true). */
export function parsearPublicaEnCartilla(valor: unknown): boolean {
  const limpio = limpiarCelda(valor);
  if (!limpio) return true;
  const norm = normalizarTexto(limpio);
  return !(
    norm === "no" ||
    norm === "no publica" ||
    norm === "false" ||
    norm === "0" ||
    norm === "n"
  );
}

const RUBROS_CANONICOS: Record<string, string> = {
  "centros de diagnostco y tratamiento": "CENTROS DE DIAGNOSTICO Y TRATAMIENTO",
  "centros de diagnostico y tratamiento": "CENTROS DE DIAGNOSTICO Y TRATAMIENTO",
};

/** Limpia el rubro de cartilla y corrige errores de tipeo frecuentes del Excel. */
export function normalizarRubroCartilla(valor: unknown): string | null {
  const limpio = limpiarCelda(valor);
  if (!limpio) return null;
  const norm = normalizarTexto(limpio);
  return RUBROS_CANONICOS[norm] ?? limpio;
}

/**
 * Normaliza un nombre o razón social para cruce determinístico:
 * mayúsculas, sin tildes, sin formas societarias/títulos ni signos de puntuación.
 */
export function normalizarClaveNombre(valor: string | null | undefined): string {
  if (!valor) return "";
  return String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\b(S\.?A\.?C\.?I\.?|S\.?A\.?|S\.?R\.?L\.?|S\.?C\.?S\.?|S\.?A\.?U\.?|DR|DRA|LIC|PROV|PRIV)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const SUFIJOS_RED_RE = /\s*(?:[-–—,/]\s*)?(?:GRUPO\s+BASA|RED\s+BASA|BASA|FECLIBA|ACLINOR|HORUS|AMPES|FOCIBA|FARMANEXUS|KOOLDENT)\s*$/i;

/**
 * Genera claves alternativas de un nombre para mejorar el cruce entre Cartilla y
 * Relevamiento sin perder precisión:
 * 1) Nombre completo normalizado.
 * 2) Sin texto entre paréntesis (...).
 * 3) Sin sufijos de red al final (ej. "GRUPO BASA", "FECLIBA").
 */
export function clavesAlternativasNombre(valor: string | null | undefined): string[] {
  if (!valor) return [];
  const bruto = String(valor).trim();
  if (!bruto) return [];

  const sinParentesis = bruto.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const sinSufijo = bruto.replace(SUFIJOS_RED_RE, "").trim();
  const sinAmbos = sinParentesis.replace(SUFIJOS_RED_RE, "").trim();

  const claves = new Set<string>();
  for (const variante of [bruto, sinParentesis, sinSufijo, sinAmbos]) {
    const k = normalizarClaveNombre(variante);
    if (k.length >= 2) claves.add(k);
  }
  return [...claves];
}
