// CANTIDAD casi siempre es la presentación ("X 30 Comp") y la columna de auditoría casi siempre
// un porcentaje de cobertura: solo un conteo claro se toma como número.
import { clave, compactar, celdaATexto } from "../importar/texto";
import { largo } from "../validar";

const MAX_CANTIDAD = 10000;
const MAX_COBERTURA = 40;
const NUMERO_SUELTO = /^\d+(?:[.,]\d{1,2})?$/;
const CONTEO = /^(\d+)\s*(?:ENV|ENVASES?|CAJAS?|JERINGAS?|UNIDAD(?:ES)?|AMPOLLAS?|FRASCOS?|SOBRES?|LAPICERAS?)\.?$/i;
const PORCENTAJE = /^(\d{1,3}(?:[.,]\d{1,2})?)\s*%\s*(WP)?$/i;

const enRango = (n: number): number | null => {
  const r = Math.round(n * 100) / 100;
  return Number.isFinite(r) && r > 0 && r <= MAX_CANTIDAD ? r : null;
};

// `texto` es null cuando la celda es un número suelto: no hay nada más que mostrar.
export function leerCantidad(celda: unknown): { cantidad: number | null; texto: string | null } {
  const texto = compactar(celdaATexto(celda));
  if (texto === "") return { cantidad: null, texto: null };
  if (typeof celda === "number" || NUMERO_SUELTO.test(texto)) {
    const cantidad = enRango(Number(texto.replace(",", ".")));
    return { cantidad, texto: cantidad === null ? texto : null };
  }
  const conteo = CONTEO.exec(texto);
  return { cantidad: conteo ? enRango(Number(conteo[1])) : null, texto };
}

export type Auditoria = { cantidadAutorizada: number | null; cobertura: string | null; nota: string | null };

function coberturaNormalizada(texto: string): string {
  const porcentaje = PORCENTAJE.exec(texto);
  if (porcentaje) return `${Number(porcentaje[1].replace(",", "."))} %${porcentaje[2] ? " WP" : ""}`;
  const c = clave(texto);
  if (c === "PARCIAL" || c === "PACIAL") return "Parcial";
  if (/^SOLO PRESUP\w*\.?$/.test(c)) return "Solo presupuesto";
  return texto;
}

// Un texto largo no entra como cobertura: queda como nota (observaciones).
export function leerAuditoria(celda: unknown): Auditoria {
  const vacia: Auditoria = { cantidadAutorizada: null, cobertura: null, nota: null };
  const { cantidad, texto } = leerCantidad(celda);
  if (cantidad !== null) return { ...vacia, cantidadAutorizada: cantidad };
  if (texto === null) return vacia;
  if (typeof celda === "number" || largo(texto) > MAX_COBERTURA) return { ...vacia, nota: texto };
  return { ...vacia, cobertura: coberturaNormalizada(texto) };
}
