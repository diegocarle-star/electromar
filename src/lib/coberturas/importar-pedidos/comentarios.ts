// Comentarios de celda tal como los exporta la planilla: por cada hilo, una línea "======",
// una "ID#…", una "Autor (fecha hora)" y después el cuerpo. Acá queda solo el cuerpo.
import { compactar } from "../importar/texto";

const SEPARADOR_DE_HILO = /^=+$/;
const IDENTIFICADOR = /^ID#/i;
const FIRMA = /^.*\(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\)$/;

export function lineasDeComentario(texto: string | undefined): string[] {
  return (texto ?? "")
    .split(/\r?\n/)
    .map(compactar)
    .filter((l) => l !== "" && !SEPARADOR_DE_HILO.test(l) && !IDENTIFICADOR.test(l) && !FIRMA.test(l));
}
