// Pruebas del link de YouTube y de la validación de la ficha (sin base ni red).
import { extraerVideoId, urlIncrustada } from "./youtube";
import { validarFicha, type EntradaFicha } from "./validar";
import { DATOS_SERIE, SERIES, esSerie } from "./series";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- Links de YouTube ---
const ID = "dQw4w9WgXcQ";
for (const link of [
  ID,
  `https://youtu.be/${ID}`,
  `https://youtu.be/${ID}?si=abc123`,
  `https://www.youtube.com/watch?v=${ID}`,
  `https://www.youtube.com/watch?v=${ID}&t=42s`,
  `https://youtube.com/watch?feature=share&v=${ID}`,
  `https://m.youtube.com/watch?v=${ID}`,
  `https://www.youtube.com/embed/${ID}`,
  `https://www.youtube.com/shorts/${ID}`,
  `https://www.youtube.com/live/${ID}?si=x`,
  `https://www.youtube-nocookie.com/embed/${ID}`,
  `  https://youtu.be/${ID}  `,
]) {
  check(extraerVideoId(link) === ID, `reconoce ${link}`);
}
for (const link of [
  "",
  "hola",
  "https://vimeo.com/123456789",
  `https://youtube.com.malo.com/watch?v=${ID}`,
  `https://malo.com/?u=https://youtu.be/${ID}`,
  `https://malo.com/watch?v=${ID}`,
  "https://www.youtube.com/watch?v=corto",
  "https://www.youtube.com/watch?v=demasiado_largo_para_ser_id",
  `javascript:alert(1)//youtu.be/${ID}`,
  "https://www.youtube.com/playlist?list=PL123",
  `https://youtu.be/${ID}"><script>`,
  `ftp://youtu.be/${ID}`,
]) {
  check(extraerVideoId(link) === null, `rechaza ${link}`);
}
check(urlIncrustada(ID) === `https://www.youtube-nocookie.com/embed/${ID}?rel=0`, "arma la dirección para incrustar");

// --- Validación de la ficha ---
const base = (extra: Partial<EntradaFicha> = {}): EntradaFicha => ({
  titulo: "  Cómo pedir un resumen  ",
  descripcion: " Ejemplo ",
  video: `https://youtu.be/${ID}`,
  publicada: true,
  orden: "10",
  serie: "ia",
  preguntas: [{ enunciado: " ¿Sirve? ", opciones: [" Sí ", "No"], correcta: 0 }],
  ...extra,
});
const error = (e: Partial<EntradaFicha>) => {
  const r = validarFicha(base(e));
  return r.ok ? null : r.error;
};

const buena = validarFicha(base());
check(buena.ok, "ficha válida");
if (buena.ok) {
  check(buena.datos.titulo === "Cómo pedir un resumen", "recorta espacios del título");
  check(buena.datos.video_id === ID, "guarda solo el identificador del video");
  check(buena.datos.preguntas[0].opciones[0] === "Sí", "recorta espacios de las opciones");
  check(buena.datos.orden === 10, "orden como número");
}
const sinOrden = validarFicha(base({ orden: "" }));
check(sinOrden.ok && sinOrden.datos.orden === 100, "orden vacío = 100");
const sinPreguntas = validarFicha(base({ preguntas: [] }));
check(sinPreguntas.ok, "se puede guardar sin preguntas (solo video)");

// --- Series (01/12): IA con preguntas opcionales, Multisoft sin preguntas ---
check(buena.ok && buena.datos.serie === "ia", "la serie viaja en los datos que se guardan");
const multisoft = validarFicha(base({ serie: "multisoft", preguntas: [] }));
check(multisoft.ok && multisoft.datos.serie === "multisoft" && multisoft.datos.preguntas.length === 0, "Multisoft sin preguntas se acepta");
check(error({ serie: "multisoft" }) !== null, "Multisoft con preguntas se rechaza");
check(error({ serie: "" }) !== null, "sin serie se rechaza");
check(error({ serie: "otra" }) !== null, "una serie que no existe se rechaza");
check(error({ serie: "IA" }) !== null, "la serie distingue mayúsculas (como la base)");

// --- Botmaker (16/12): con preguntas opcionales y el curso oficial aparte ---
const botmaker = validarFicha(base({ serie: "botmaker" }));
check(botmaker.ok && botmaker.datos.serie === "botmaker" && botmaker.datos.preguntas.length === 1, "Botmaker con preguntas se acepta");
check(validarFicha(base({ serie: "botmaker", preguntas: [] })).ok, "Botmaker sin preguntas se acepta");
check(esSerie("botmaker") && !esSerie("Botmaker"), "reconoce la serie botmaker, en minúsculas");
check(DATOS_SERIE.botmaker?.ruta === "/capacitaciones/botmaker", "Botmaker tiene su propia ruta");
check(
  DATOS_SERIE.botmaker?.cursoOficial?.enlace === "https://help.botmaker.com/es/academy/courses/7828116495717034568",
  "Botmaker enlaza al curso oficial",
);
check(DATOS_SERIE.ia.cursoOficial === undefined && DATOS_SERIE.multisoft.cursoOficial === undefined, "IA y Multisoft no tienen curso oficial");
check(DATOS_SERIE.botmaker?.manual?.enlace === "/manuales/asesores-botmaker.pdf", "Botmaker tiene su manual en PDF");
check(
  SERIES.every((s) => !DATOS_SERIE[s].manual || /^\/manuales\/[a-z0-9-]+\.pdf$/.test(DATOS_SERIE[s].manual!.enlace)),
  "los manuales salen de /manuales (la ruta que la CSP deja ver como PDF)",
);
check(SERIES.every((s) => DATOS_SERIE[s]?.ruta === `/capacitaciones/${s}`), "cada serie tiene sus datos y su ruta");

check(error({ titulo: "a" }) !== null, "título muy corto");
check(error({ titulo: "x".repeat(121) }) !== null, "título muy largo");
check(error({ descripcion: "x".repeat(2001) }) !== null, "descripción muy larga");
check(error({ video: "https://vimeo.com/1" }) !== null, "video que no es de YouTube");
check(error({ orden: "1.5" }) !== null, "orden con decimales");
check(error({ orden: "-1" }) !== null, "orden negativo");
check(error({ preguntas: "no es una lista" }) !== null, "preguntas que no son una lista");
check(error({ preguntas: Array(21).fill({ enunciado: "¿Sí?", opciones: ["a", "b"], correcta: 0 }) }) !== null, "más de 20 preguntas");
check(error({ preguntas: [{ enunciado: "", opciones: ["a", "b"], correcta: 0 }] }) !== null, "pregunta vacía");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["a"], correcta: 0 }] }) !== null, "una sola opción");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["a", "b", "c", "d", "e", "f", "g"], correcta: 0 }] }) !== null, "siete opciones");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["a", "  "], correcta: 0 }] }) !== null, "opción vacía");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["Sí", "sí"], correcta: 0 }] }) !== null, "opciones repetidas");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["a", "b"], correcta: 2 }] }) !== null, "correcta fuera de rango");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: ["a", "b"] }] }) !== null, "sin correcta marcada");
check(error({ preguntas: [null] }) !== null, "pregunta nula");
check(error({ preguntas: [{ enunciado: "¿Sí?", opciones: [1, 2], correcta: 0 }] }) !== null, "opciones que no son texto");

console.log(`\n${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
