// Validación de la ficha de una capacitación. Sin dependencias del servidor:
// la usan la acción que guarda y las pruebas. La base vuelve a validar lo
// mismo (checks de las tablas y la función guardar_capacitacion).
import { extraerVideoId } from "./youtube";
import { DATOS_SERIE, esSerie, type Serie } from "./series";

export const LIMITES = {
  preguntas: 20,
  opcionesMin: 2,
  opcionesMax: 6,
  titulo: 120,
  descripcion: 2000,
  enunciado: 500,
  opcion: 300,
} as const;

export type PreguntaEditor = { enunciado: string; opciones: string[]; correcta: number };

// Lo que recibe la función guardar_capacitacion de la base.
export type FichaCapacitacion = {
  titulo: string;
  descripcion: string;
  video_id: string;
  publicada: boolean;
  orden: number;
  serie: Serie;
  preguntas: PreguntaEditor[];
};

export type EntradaFicha = {
  titulo: string;
  descripcion: string;
  video: string;
  publicada: boolean;
  orden: string;
  serie: string;
  preguntas: unknown;
};

export type ResultadoValidacion = { ok: true; datos: FichaCapacitacion } | { ok: false; error: string };

export function validarFicha(entrada: EntradaFicha): ResultadoValidacion {
  const error = (mensaje: string): ResultadoValidacion => ({ ok: false, error: mensaje });

  const titulo = entrada.titulo.trim();
  if (titulo.length < 3) return error("Ponele un título de al menos 3 letras.");
  if (titulo.length > LIMITES.titulo) return error(`El título no puede pasar de ${LIMITES.titulo} caracteres.`);

  const descripcion = entrada.descripcion.trim();
  if (descripcion.length > LIMITES.descripcion) {
    return error(`La descripción no puede pasar de ${LIMITES.descripcion} caracteres.`);
  }

  const video_id = extraerVideoId(entrada.video);
  if (!video_id) {
    return error("No reconozco ese link de YouTube. Copialo desde el botón Compartir del video.");
  }

  const orden = entrada.orden.trim() === "" ? 100 : Number(entrada.orden);
  if (!Number.isInteger(orden) || orden < 0 || orden > 9999) {
    return error("El orden tiene que ser un número entero entre 0 y 9999.");
  }

  if (!esSerie(entrada.serie)) return error("Elegí en qué apartado va la capacitación.");
  const serie = entrada.serie;

  if (!Array.isArray(entrada.preguntas)) return error("No se pudo leer el cuestionario. Recargá la página.");
  if (!DATOS_SERIE[serie].conCuestionario && entrada.preguntas.length > 0) {
    return error(`Las capacitaciones de ${DATOS_SERIE[serie].corto} no llevan preguntas.`);
  }
  if (entrada.preguntas.length > LIMITES.preguntas) {
    return error(`El cuestionario puede tener hasta ${LIMITES.preguntas} preguntas.`);
  }

  const preguntas: PreguntaEditor[] = [];
  for (const [i, cruda] of entrada.preguntas.entries()) {
    const n = i + 1;
    const p = cruda as Partial<PreguntaEditor> | null;
    const enunciado = typeof p?.enunciado === "string" ? p.enunciado.trim() : "";
    if (enunciado.length < 3) return error(`Pregunta ${n}: escribí la pregunta.`);
    if (enunciado.length > LIMITES.enunciado) {
      return error(`Pregunta ${n}: no puede pasar de ${LIMITES.enunciado} caracteres.`);
    }

    if (!Array.isArray(p?.opciones)) return error(`Pregunta ${n}: faltan las opciones.`);
    const opciones = p.opciones.map((o) => (typeof o === "string" ? o.trim() : ""));
    if (opciones.length < LIMITES.opcionesMin || opciones.length > LIMITES.opcionesMax) {
      return error(`Pregunta ${n}: tiene que tener entre ${LIMITES.opcionesMin} y ${LIMITES.opcionesMax} opciones.`);
    }
    if (opciones.some((o) => o.length === 0)) return error(`Pregunta ${n}: hay una opción vacía.`);
    if (opciones.some((o) => o.length > LIMITES.opcion)) {
      return error(`Pregunta ${n}: una opción pasa de ${LIMITES.opcion} caracteres.`);
    }
    if (new Set(opciones.map((o) => o.toLowerCase())).size !== opciones.length) {
      return error(`Pregunta ${n}: hay dos opciones iguales.`);
    }

    const correcta = Number(p.correcta);
    if (!Number.isInteger(correcta) || correcta < 0 || correcta >= opciones.length) {
      return error(`Pregunta ${n}: marcá cuál es la opción correcta.`);
    }
    preguntas.push({ enunciado, opciones, correcta });
  }

  return { ok: true, datos: { titulo, descripcion, video_id, publicada: entrada.publicada, orden, serie, preguntas } };
}
