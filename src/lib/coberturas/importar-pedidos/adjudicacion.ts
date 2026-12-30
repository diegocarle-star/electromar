// Quién ganó el pedido, según la frase "se otorga / adjudica a X" que la planilla deja en
// texto libre. Si la frase nombra una sola droguería reconocible, esa es la adjudicada; si
// nombra varias, está negada o no se reconoce, se mantiene el criterio histórico (la primera
// cotización con importe) y se avisa.
import { compararCotizaciones } from "../compulsa";
import { acotar } from "../importar/texto";
import { normalizarParaBuscar, type Reconocedor } from "./reconocer-drogueria";
import type { CotizacionImportable, TipoProblemaPedido } from "./tipos";

const VERBO_ADJUDICACION = /\b(?:OTORG|ADJUDIC)\w*/;
// Donde termina el nombre de la ganadora: guiones, barras, asteriscos o lo que se dice de las otras ("cotiza").
const FIN_DE_FRASE = /[-–—]|\*\*|\/|;|\.\s|\bCOTIZ/;
const NEGACION_PREVIA = /\bNO\s+(?:SE\s+)?(?:LE\s+)?$/;
const ALCANCE_FRASE = 90;
const VENTANA_NEGACION = 18;
const MAX_MOTIVO = 500;

export type Ganadora =
  | { tipo: "sin_frase" }
  | { tipo: "dudosa" }
  | { tipo: "nombrada"; drogueria: string; frase: string };

export const esFraseAdjudicacion = (texto: string): boolean =>
  VERBO_ADJUDICACION.test(normalizarParaBuscar(texto)) && !/INFORM/.test(normalizarParaBuscar(texto));

const CONECTOR_DE_VARIAS = /^\s*(?:Y|E|\+|,|&)\s*$/;
const CERCANIA_DEL_VERBO = 30;

// Nombre de la ganadora en el tramo que sigue al verbo. Las droguerías de las que la frase
// solo dice "cotiza / no cotiza" no son la ganadora; si hay otra unida por "y", "+" o ","
// (compra repartida) o no hay ninguna cerca del verbo, la frase es dudosa.
function ganadoraEnSegmento(segmento: string, cortePorCotiza: boolean, reconocer: Reconocedor): string | null {
  let menciones = reconocer(segmento);
  const ultima = menciones[menciones.length - 1];
  if (cortePorCotiza && ultima && /^\s*(?:NO\s*)?$/.test(segmento.slice(ultima.fin))) menciones = menciones.slice(0, -1);
  const primera = menciones[0];
  if (!primera || primera.inicio > CERCANIA_DEL_VERBO) return null;
  const segunda = menciones.find((m) => m.nombre !== primera.nombre);
  if (segunda && CONECTOR_DE_VARIAS.test(segmento.slice(primera.fin, segunda.inicio))) return null;
  return primera.nombre;
}

function analizarVerbo(normalizado: string, verbo: RegExpExecArray, reconocer: Reconocedor): string | null {
  if (NEGACION_PREVIA.test(normalizado.slice(Math.max(0, verbo.index - VENTANA_NEGACION), verbo.index))) return null;
  const desde = verbo.index + verbo[0].length;
  const resto = normalizado.slice(desde, desde + ALCANCE_FRASE);
  const corte = FIN_DE_FRASE.exec(resto);
  const segmento = corte ? resto.slice(0, corte.index) : resto;
  return ganadoraEnSegmento(segmento, corte !== null && corte[0].startsWith("COTIZ"), reconocer);
}

// Una celda puede traer más de una frase ("se otorga a A … se otorga a B"): si no coinciden, es dudosa.
function analizarFrase(texto: string, reconocer: Reconocedor): Ganadora {
  const normalizado = normalizarParaBuscar(texto);
  const verbos = [...normalizado.matchAll(new RegExp(VERBO_ADJUDICACION, "g"))];
  if (verbos.length === 0) return { tipo: "sin_frase" };
  const nombres = verbos.map((v) => analizarVerbo(normalizado, v, reconocer));
  const unico = new Set(nombres);
  if (unico.size !== 1 || nombres[0] === null) return { tipo: "dudosa" };
  return { tipo: "nombrada", drogueria: nombres[0], frase: acotar(texto, MAX_MOTIVO).texto };
}

export function detectarGanadora(textos: readonly string[], reconocer: Reconocedor): Ganadora {
  const frases = textos.map((t) => analizarFrase(t, reconocer)).filter((g) => g.tipo !== "sin_frase");
  if (frases.length === 0) return { tipo: "sin_frase" };
  const nombradas = frases.filter((g) => g.tipo === "nombrada");
  const nombres = new Set(nombradas.map((g) => g.drogueria));
  if (nombradas.length !== frases.length || nombres.size !== 1) return { tipo: "dudosa" };
  return nombradas[0];
}

export type Adjudicacion = {
  indice: number | null;
  monto: number | null;
  motivo: string | null;
  aviso: TipoProblemaPedido | null;
  // Droguería que ganó según la frase pero que no trae importe en la planilla.
  sinImporte?: string;
};

const MOTIVO_HISTORICO = "Histórico Excel: elegido P1";
const esElegible = (c: CotizacionImportable): boolean => c.estado !== "no_cotiza" && c.importe !== null;

function esLaMejor(cotizaciones: readonly CotizacionImportable[], indice: number): boolean {
  const elegida = cotizaciones[indice];
  const conPrecio = cotizaciones
    .map((c, i) => ({ id: i + 1, drogueriaId: i + 1, estado: c.estado, tipoOferta: c.tipo_oferta, importe: c.importe }))
    .filter((c) => c.importe !== null);
  const { mejorOferta } = compararCotizaciones(conPrecio);
  const superaLaMejor = mejorOferta && elegida.importe !== null && elegida.importe > (mejorOferta.importe ?? 0);
  return elegida.estado === "completa" && !superaLaMejor;
}

export function resolverAdjudicacion(
  cotizaciones: readonly CotizacionImportable[],
  ganadora: Ganadora,
  montoTotal: number | null,
  // PRESUPUESTO 1 sin importe: es la ganadora salvo que una frase diga otra cosa.
  unoSinImporte: string | null = null,
): Adjudicacion {
  if (unoSinImporte && ganadora.tipo !== "nombrada" && !cotizaciones.some((c) => c.drogueria === unoSinImporte && esElegible(c))) {
    return { indice: null, monto: montoTotal, motivo: null, aviso: "adjudicacion_sin_importe", sinImporte: unoSinImporte };
  }
  let indice = cotizaciones.findIndex(esElegible);
  let aviso: TipoProblemaPedido | null = ganadora.tipo === "dudosa" ? "adjudicacion_dudosa" : null;
  let motivoNombrada: string | null = null;

  if (ganadora.tipo === "nombrada") {
    const nombrada = cotizaciones.findIndex((c) => c.drogueria === ganadora.drogueria && esElegible(c));
    if (nombrada < 0) {
      return { indice: null, monto: montoTotal, motivo: ganadora.frase, aviso: "adjudicacion_sin_importe", sinImporte: ganadora.drogueria };
    }
    indice = nombrada;
    motivoNombrada = ganadora.frase;
    aviso = null;
  }
  if (indice < 0) return { indice: null, monto: montoTotal, motivo: null, aviso };

  const monto = montoTotal ?? cotizaciones[indice].importe;
  if (esLaMejor(cotizaciones, indice)) return { indice, monto, motivo: null, aviso };
  return { indice, monto, motivo: motivoNombrada ?? MOTIVO_HISTORICO, aviso };
}
