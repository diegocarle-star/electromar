// Pruebas de las funciones puras de recibos (sin base ni red).
import {
  agruparPorAnio, esRutaDeLote, esTipo, esUuid, etiquetaPeriodo, etiquetaTipo, fechaCorta,
  limpiarNombreArchivo, nombreDescarga, normalizar, ordenarRecibos, partesPeriodo, periodoDesde,
  reciboNuevo, rutaArchivo, sugerirEmpleado, TAMANO_MAXIMO, validarPdf, type MiRecibo,
} from "./formato";
import { pdfDeEjemplo, RECIBOS_DEMO } from "./demo";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- Identificadores ---
check(esUuid("3f2b8c1e-9a4d-4c7b-8e21-0a1b2c3d4e5f"), "uuid válido");
for (const malo of ["", "123", "3F2B8C1E-9A4D-4C7B-8E21-0A1B2C3D4E5F", "3f2b8c1e-9a4d-4c7b-8e21-0a1b2c3d4e5f/../x", "' or 1=1 --"]) {
  check(!esUuid(malo), `no es uuid: ${malo}`);
}

// --- Período ---
check(partesPeriodo("2026-10-01")?.anio === 2026 && partesPeriodo("2026-10-01")?.mes === 10, "partes de 2026-10-01");
for (const malo of ["2026-10-15", "2026-13-01", "2026-00-01", "octubre", "", "2026-10-01T00:00:00Z"]) {
  check(partesPeriodo(malo) === null, `período inválido: ${malo}`);
}
check(etiquetaPeriodo("2026-10-01") === "Octubre 2026", "etiqueta de octubre");
check(etiquetaPeriodo("2026-01-01") === "Enero 2026", "enero no se corre a diciembre por la zona horaria");
check(etiquetaPeriodo("2025-12-01") === "Diciembre 2025", "etiqueta de diciembre");
check(etiquetaPeriodo("cualquier cosa") === "Período sin fecha", "período roto no rompe la pantalla");
check(etiquetaTipo("mensual") === "Sueldo" && etiquetaTipo("aguinaldo") === "Aguinaldo" && etiquetaTipo("otro") === "Otro", "etiquetas de tipo");

// --- Nombre de descarga: neutro, sin datos de la persona ---
check(nombreDescarga("2026-10-01", "mensual") === "recibo-2026-10.pdf", "nombre del sueldo");
check(nombreDescarga("2026-06-01", "aguinaldo") === "aguinaldo-2026-06.pdf", "nombre del aguinaldo");
check(nombreDescarga("2026-03-01", "otro") === "recibo-otro-2026-03.pdf", "nombre de 'otro'");
check(nombreDescarga("roto", "mensual") === "recibo.pdf", "nombre con período roto");
check(/^[a-z0-9.-]+$/.test(nombreDescarga("2026-10-01", "mensual")), "el nombre no lleva espacios ni comillas");

// --- Fechas ---
check(fechaCorta("2026-11-04T13:10:00Z") === "04/11/2026", "fecha corta");
check(fechaCorta("2026-11-05T01:30:00Z") === "04/11/2026", "se muestra en hora de Argentina (01:30 UTC es el día anterior)");
check(fechaCorta(null) === "" && fechaCorta("no es fecha") === "", "fecha vacía o rota");

// --- Orden, grupos y recibo nuevo ---
const r = (id: string, periodo: string, tipo: MiRecibo["tipo"], vistoEn: string | null = "2026-01-01T00:00:00Z"): MiRecibo =>
  ({ id, periodo, tipo, disponibleDesde: null, vistoEn });
const lista = [
  r("a", "2025-12-01", "aguinaldo"),
  r("b", "2026-06-01", "aguinaldo", null),
  r("c", "2026-10-01", "mensual", null),
  r("d", "2026-06-01", "mensual"),
  r("e", "2025-12-01", "mensual"),
];
check(ordenarRecibos(lista).map((x) => x.id).join("") === "cdbea", "más nuevo arriba; en el mismo mes, sueldo antes que aguinaldo");
check(lista.map((x) => x.id).join("") === "abcde", "ordenar no modifica la lista original");
const grupos = agruparPorAnio(lista);
check(grupos.length === 2 && grupos[0].anio === 2026 && grupos[1].anio === 2025, "dos años, el más nuevo primero");
check(grupos[0].recibos.length === 3 && grupos[1].recibos.length === 2, "cada recibo en su año");
check(agruparPorAnio([]).length === 0, "sin recibos, sin grupos");
check(reciboNuevo(lista)?.id === "c", "el destacado es el más nuevo sin abrir");
check(reciboNuevo(lista.filter((x) => x.vistoEn !== null)) === null, "si abrió todos, no hay destacado");
check(reciboNuevo([]) === null, "sin recibos, no hay destacado");

// --- Datos de ejemplo ---
check(RECIBOS_DEMO.every((x) => esUuid(x.id) && partesPeriodo(x.periodo) !== null), "los datos de ejemplo tienen id y período válidos");
check(new Set(RECIBOS_DEMO.map((x) => x.id)).size === RECIBOS_DEMO.length, "sin ids repetidos");
check(!JSON.stringify(RECIBOS_DEMO).match(/neto|bruto|importe|sueldo_/i), "los datos de ejemplo no traen importes");

// --- PDF de ejemplo: que sea un PDF bien armado ---
const pdf = pdfDeEjemplo(["RECIBO DE EJEMPLO", "Período (con acento) y \ barras"]);
check(pdf.startsWith("%PDF-1.4"), "empieza con %PDF");
check(pdf.trimEnd().endsWith("%%EOF"), "termina con %%EOF");
check(/^[\x00-\x7f]*$/.test(pdf), "solo caracteres de un byte (así las posiciones internas son correctas)");
const inicioTabla = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
check(pdf.slice(inicioTabla, inicioTabla + 4) === "xref", "startxref apunta a la tabla");
const posiciones = [...pdf.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
check(posiciones.length === 5 && posiciones.every((p, i) => pdf.slice(p).startsWith(`${i + 1} 0 obj`)), "cada objeto está donde dice la tabla");
const flujo = /<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(pdf);
check(!!flujo && Number(flujo[1]) === flujo[2].length, "el largo declarado del contenido coincide");

// --- Carga: período y tipo ---
check(periodoDesde(2026, 10) === "2026-10-01" && periodoDesde(2026, 1) === "2026-01-01", "período desde mes y año");
for (const [a, m] of [[2026, 0], [2026, 13], [1999, 5], [2101, 1], [2026.5, 3], [NaN, 3]]) {
  check(periodoDesde(a, m) === null, `período inválido: ${a}-${m}`);
}
check(esTipo("mensual") && esTipo("aguinaldo") && esTipo("otro") && !esTipo("bono") && !esTipo(""), "tipos válidos");

// --- Carga: ruta del archivo ---
const U1 = "3f2b8c1e-9a4d-4c7b-8e21-0a1b2c3d4e5f";
check(rutaArchivo(7, U1) === `lotes/7/${U1}.pdf`, "ruta del archivo");
check(esRutaDeLote(rutaArchivo(7, U1), 7), "la ruta es de su lote");
check(!esRutaDeLote(rutaArchivo(7, U1), 8), "no es de otro lote");
for (const mala of [`lotes/7/${U1}.PDF`, `lotes/7/ana octubre.pdf`, `lotes/7/../8/${U1}.pdf`, `otra/7/${U1}.pdf`, `lotes/07/${U1}.pdf/x`]) {
  check(!esRutaDeLote(mala, 7), `ruta rechazada: ${mala}`);
}

// --- Carga: validar el PDF antes de subir ---
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
check(validarPdf("ana.pdf", 50000, PDF) === null, "un PDF normal pasa");
check(validarPdf("ANA.PDF", 50000, PDF) === null, "la extensión en mayúsculas también");
check(validarPdf("ana.docx", 50000, PDF) !== null, "rechaza otra extensión");
check(validarPdf("ana.pdf", 50000, EXE) !== null, "rechaza un archivo renombrado a .pdf");
check(validarPdf("ana.pdf", 0, PDF) !== null, "rechaza un archivo vacío");
check(validarPdf("ana.pdf", TAMANO_MAXIMO, PDF) === null, "acepta justo 4 MB");
check(validarPdf("ana.pdf", TAMANO_MAXIMO + 1, PDF) !== null, "rechaza más de 4 MB");
check(validarPdf("ana.pdf", 10, new Uint8Array([0x25, 0x50])) !== null, "rechaza si no hay bytes suficientes");
check(limpiarNombreArchivo("  ana\u0000octubre.pdf ") === "anaoctubre.pdf", "saca caracteres de control y espacios");
check(limpiarNombreArchivo("x".repeat(300)).length === 200, "recorta nombres larguísimos");
check(limpiarNombreArchivo("   ") === "archivo.pdf", "nombre vacío");

// --- Carga: sugerencia por nombre de archivo ---
const gente = [
  { id: "1", usuario: "ana" },
  { id: "2", usuario: "anabel" },
  { id: "3", usuario: "laura" },
  { id: "4", usuario: "laura.gomez" },
  { id: "5", usuario: "jose" },
];
const sug = (n: string) => sugerirEmpleado(n, gente)?.id ?? null;
check(normalizar("  Peña GARCÍA ") === "pena garcia", "normalizar saca acentos y mayúsculas");
check(sug("ana_octubre.pdf") === "1", "ana_octubre -> ana");
check(sug("Ana Octubre.PDF") === "1", "sin importar mayúsculas");
check(sug("ana.pdf") === "1", "solo el usuario");
check(sug("anabel-octubre.pdf") === "2", "anabel no se confunde con ana");
check(sug("laura.gomez_oct.pdf") === "4", "gana el usuario más largo");
check(sug("laura_oct.pdf") === "3", "laura sola");
check(sug("José-10-2026.pdf") === "5", "con acento en el archivo");
check(sug("recibo_ana.pdf") === null, "tiene que EMPEZAR con el usuario");
check(sug("anaclara.pdf") === null, "ni ana ni anabel para anaclara");
check(sug("escaneo 0034.pdf") === null, "sin coincidencia, sin sugerencia");
check(sugerirEmpleado("ab_oct.pdf", [{ id: "x", usuario: "ab" }]) === null, "no sugiere con usuarios de menos de 3 letras");

console.log(`\n${ok} pruebas OK, ${fallas} fallas`);
process.exit(fallas ? 1 : 0);
