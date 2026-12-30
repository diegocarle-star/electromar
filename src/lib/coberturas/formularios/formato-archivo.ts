// Formato de los archivos del formulario, mirando los primeros bytes (no el
// nombre). Se revisa ANTES que el tamaño: un HEIC de 6 MB necesita que le
// digan que el formato no sirve, no que pesa de más.
import { tipoPorFirma } from "../adjuntos";
import { TEXTOS_FORMULARIO as T } from "./ficha-textos";

const MARCA_FTYP = [0x66, 0x74, 0x79, 0x70]; // "ftyp", desde el byte 4
const MARCAS_HEIC = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

const texto = (b: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...b.slice(desde, hasta));

// Las fotos del iPhone (HEIC/HEIF) son el caso típico: se explica cómo resolverlo.
function esHeic(inicio: Uint8Array): boolean {
  if (inicio.length < 12) return false;
  return MARCA_FTYP.every((x, i) => inicio[4 + i] === x) && MARCAS_HEIC.has(texto(inicio, 8, 12));
}

// null si es JPG, PNG, WebP o PDF; si no, el mensaje que corresponde.
export function errorDeFormatoArchivo(inicio: Uint8Array): string | null {
  if (tipoPorFirma(inicio)) return null;
  return esHeic(inicio) ? T.formatoHeic : T.formatoNoPermitido;
}
