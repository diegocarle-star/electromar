// Frases de las columnas de seguimiento que definen el estado: retiro cumplido, medicación
// disponible para retirar y compra que no se hizo.
import { acotar, clave, compactar } from "../importar/texto";
import { constaEntregado } from "./entrega";

const MAX_MOTIVO_ANULACION = 500;
const RETIRADO = /\bRETIRAD\w*/g;
// Con tilde: "RETIRÓ" es cumplido; "retiro en farmacia" es solo el sustantivo.
const RETIRO_CUMPLIDO = /(?<!\p{L})retiró(?!\p{L})/giu;
// "AUN NO HA SIDO…", "PENDIENTE DE…", "FALTA SER…": hasta tres palabras entre la negación y el verbo.
const NEGACION_PREVIA = /\b(?:(?:NO|SIN|PENDIENTE|FALTA)\s+(?:\p{L}+\s+){0,3}|SER\s+)$/iu;
const OFRECE_RETIRO = /\b(?:SE\s+(?:LE\s+)?DISPENSA|RETIRA\s+(?:POR|EN)|PODRA\s+RETIRAR|PARA\s+ENTREGARSE\s+EN)\b/;
const NIEGA_RETIRO = /\bNO\s+(?:(?:SE|LE|LO|LA)\s+)*(?:DISPENSA|PODRA\s+RETIRAR|PUEDE\s+RETIRAR|RETIRA)/;
const SIN_COMPRA = /\bNO\s+SE\s+REALIZ[AO]\s+LA\s+COMPRA\b/;
const CERRADO_SIN_COMPRA = /\bCERRADO\s+SIN\s+COMPRA\b/;

const sinNegar = (texto: string, patron: RegExp): boolean =>
  [...texto.matchAll(patron)].some((m) => !NEGACION_PREVIA.test(texto.slice(0, m.index)));

export const constaRetiroCumplido = (texto: string): boolean =>
  constaEntregado(texto) || sinNegar(clave(texto), RETIRADO) || sinNegar(compactar(texto).normalize("NFC"), RETIRO_CUMPLIDO);

export const niegaRetiro = (texto: string): boolean => NIEGA_RETIRO.test(clave(texto));

export const ofreceRetiro = (texto: string): boolean => !niegaRetiro(texto) && OFRECE_RETIRO.test(clave(texto));

// El texto de la planilla que dice que la compra no se hizo (null si se hizo o no se sabe).
export function motivoSinCompra(presupuestoUno: string, seguimiento: readonly string[]): string | null {
  const frase = seguimiento.find((t) => SIN_COMPRA.test(clave(t)));
  const texto = frase ?? ([CERRADO_SIN_COMPRA, SIN_COMPRA].some((p) => p.test(clave(presupuestoUno))) ? presupuestoUno : null);
  return texto === null ? null : acotar(compactar(texto), MAX_MOTIVO_ANULACION).texto;
}
