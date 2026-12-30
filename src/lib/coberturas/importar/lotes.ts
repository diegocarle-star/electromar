// Los afiliados se mandan a la base de a tantos por vez (la RPC acepta hasta
// 100): cada lote es una llamada, así un corte a la mitad no pierde lo ya cargado.
// También se limita el tamaño del JSON: las Server Actions rechazan cuerpos de más de 1 MB.
export const TAMANO_LOTE = 50;
export const TOPE_LOTE_BASE = 100;
export const MAX_BYTES_LOTE = 800 * 1024;

const codificador = new TextEncoder();
const bytesDe = (item: unknown): number => codificador.encode(JSON.stringify(item)).length + 1;

// Parte por cantidad y por bytes del JSON. Un elemento que solo ya pasa el
// límite va en su propio lote (la validación lo rechaza después, no se pierde).
export function partirEnLotes<T>(items: readonly T[], tamano = TAMANO_LOTE, maxBytes = MAX_BYTES_LOTE): T[][] {
  const lotes: T[][] = [];
  let actual: T[] = [];
  let bytes = 2;
  for (const item of items) {
    const suyos = bytesDe(item);
    if (actual.length > 0 && (actual.length >= tamano || bytes + suyos > maxBytes)) {
      lotes.push(actual);
      actual = [];
      bytes = 2;
    }
    actual.push(item);
    bytes += suyos;
  }
  if (actual.length > 0) lotes.push(actual);
  return lotes;
}
