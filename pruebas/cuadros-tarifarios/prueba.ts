// Pruebas de Cuadros Tarifarios SSS (funciones puras, datos inventados).
// Cómo correrlas: ver LEEME.md.
import { leerLibro, parsearPeriodo, parsearRango, parsearValor, separarRegiones, normalizarProvincia, NOMBRE_CABA } from "./leer";
import { ejemploDiciembre, quitarFilaQueEmpiece, ponerCelda } from "./ejemplo";
import { armarArchivos, clavePlan, formatearTasa, planesDe, resultadoFinal, type DatosPlan } from "./armar";
import type { Hoja } from "./tipos";
import { leerDatosGuardados, guardarDatos, CLAVE_GUARDADO } from "./guardados";

let ok = 0, mal = 0;
const check = (cond: boolean, msg: string) => { if (cond) ok++; else { mal++; console.log("FALLA:", msg); } };

// ---- Tarea 1: lectura ----
check(parsearPeriodo("   Nomina Directos - Vigencia Diciembre 2026") === 202612, "período diciembre");
check(parsearPeriodo("Nomina Desregulados - Vigencia SETIEMBRE 2026") === 202609, "setiembre");
check(parsearPeriodo("Nomina Directos - Vigencia Septiembre 2026") === 202609, "septiembre");
check(parsearPeriodo("Nómina Directos - Vigencia Diciembre 2026") === 202612, "nómina con tilde");
check(parsearPeriodo("Nomina Directos - Vigencia Marzoo 2026") === null, "mes desconocido");
check(JSON.stringify(parsearRango("De 1 a 29 años")) === '{"desde":1,"hasta":29}', "rango de/a");
check(JSON.stringify(parsearRango("Mayor de 60 años")) === '{"desde":60,"hasta":100}', "mayor de");
check(parsearRango("Todos") === null, "rango desconocido");
check(parsearValor(92669.28279) === 92669.28279 && parsearValor("92.669,28") === 92669.28, "valor número y texto");
check(parsearValor("$ 1.234,5") === 1234.5 && parsearValor("1234.56") === 1234.56, "valor con signo y con punto");
check(parsearValor("") === null && parsearValor(null) === null && parsearValor("abc") === null, "valor vacío o basura");
check(JSON.stringify(separarRegiones("Buenos Aires, CABA,Córdoba")) === '["Buenos Aires","CABA","Córdoba"]', "regiones con coma");
check(JSON.stringify(separarRegiones("Buenos Aires y CABA")) === '["Buenos Aires","CABA"]', "regiones con y");
check(JSON.stringify(separarRegiones("Santiago del Estero")) === '["Santiago del Estero"]', "provincia con 'del' no se parte");
check(normalizarProvincia("Córdoba") === "CORDOBA" && normalizarProvincia(" entre ríos ") === "ENTRE RIOS", "provincia sin tildes");
check(normalizarProvincia("CABA") === NOMBRE_CABA && normalizarProvincia("Capital Federal") === NOMBRE_CABA, "CABA");
check(normalizarProvincia("Ciudad Autónoma de Buenos Aires") === NOMBRE_CABA, "CABA con nombre largo");
check(normalizarProvincia("Cordova") === null, "provincia desconocida");

const { bloques, hallazgos } = leerLibro(ejemploDiciembre());
check(hallazgos.filter((h) => h.gravedad === "error").length === 0, `ejemplo sin errores: ${JSON.stringify(hallazgos)}`);
check(bloques.length === 6, `bloques: ${bloques.length}`); // 2 Bienestar + 4 Eminente
const b0 = bloques[0];
check(b0.empresa === "BIENESTAR SALUD S.A" && b0.rnemp === 117252 && b0.modalidad === 1 && b0.periodo === 202612, "primer bloque");
check(b0.hoja === "BIENESTAR" && b0.fila === 2, "ubicación del primer bloque");
check(b0.precios.length === 5 && b0.precios[0].plan === "Plan RG 750" && b0.precios[4].desde === 60 && b0.precios[4].hasta === 100, "precios del bloque");
check(b0.precios[0].valor === 100000 && b0.precios[1].valor === 120000.555, "valores sin redondear al leer");
check(JSON.stringify(b0.regiones) === `["BUENOS AIRES","${NOMBRE_CABA}","CORDOBA"]` && b0.copago === 1 && b0.capitas === 0, "pie de Bienestar");
check(bloques[1].modalidad === 0 && bloques[1].rnemp === 117252, "Desregulados de Bienestar");
check(bloques[2].rnemp === 120689 && bloques[2].regiones.join() === "CORDOBA" && bloques[2].copago === 0, "pie del primer grupo de Eminente");
check(bloques[4].precios[0].plan === "Plan EMI 550" && bloques[4].regiones.length === 2, "segundo grupo de Eminente");
check(bloques[4].empresa === "EMINENTE MEDICINAL S.A", "empresa del segundo grupo");

// errores con ubicación
const sinRnemp = ejemploDiciembre(); quitarFilaQueEmpiece(sinRnemp, "BIENESTAR", "RNEMP");
check(leerLibro(sinRnemp).hallazgos.some((h) => h.gravedad === "error" && /RNEMP/.test(h.mensaje) && /BIENESTAR/.test(h.donde ?? "")), "falta RNEMP");
const sinProv = ejemploDiciembre(); quitarFilaQueEmpiece(sinProv, "EMINENTE", "Córdoba");
check(leerLibro(sinProv).hallazgos.some((h) => h.gravedad === "error" && /provincia/i.test(h.mensaje)), "faltan provincias");
const provMala = ejemploDiciembre(); ponerCelda(provMala, "BIENESTAR", 12, 0, "Buenos Aires, Cordova");
check(leerLibro(provMala).hallazgos.some((h) => h.gravedad === "error" && /Cordova/.test(h.mensaje) && /fila 12/.test(h.donde ?? "")), "provincia desconocida en el pie");
const precioVacio = ejemploDiciembre(); ponerCelda(precioVacio, "BIENESTAR", 5, 2, "");
check(leerLibro(precioVacio).hallazgos.some((h) => h.gravedad === "error" && /fila 5/.test(h.donde ?? "")), "precio vacío");
const precioTexto = ejemploDiciembre(); ponerCelda(precioTexto, "BIENESTAR", 5, 2, "120.000,55");
const lt = leerLibro(precioTexto);
check(lt.hallazgos.every((h) => h.gravedad !== "error") && lt.bloques[0].precios[1].valor === 120000.55, "precio como texto con coma");
const rangoMalo = ejemploDiciembre(); ponerCelda(rangoMalo, "BIENESTAR", 4, 3, "Adultos");
check(leerLibro(rangoMalo).hallazgos.some((h) => h.gravedad === "error" && /fila 4/.test(h.donde ?? "")), "rango desconocido");
const cosegMalo = ejemploDiciembre(); ponerCelda(cosegMalo, "BIENESTAR", 13, 0, "Coseguro: QUIZAS");
check(leerLibro(cosegMalo).hallazgos.some((h) => h.gravedad === "error" && /Coseguro/i.test(h.mensaje)), "coseguro desconocido");
const capMala = ejemploDiciembre(); ponerCelda(capMala, "BIENESTAR", 14, 0, "Capitas: muchas");
check(leerLibro(capMala).hallazgos.some((h) => h.gravedad === "error" && /C[aá]pitas/i.test(h.mensaje)), "cápitas no numéricas");
const mesMalo = ejemploDiciembre(); ponerCelda(mesMalo, "BIENESTAR", 2, 0, "Nomina Directos - Vigencia Diciembree 2026");
check(leerLibro(mesMalo).hallazgos.some((h) => h.gravedad === "error" && /fila 2/.test(h.donde ?? "")), "mes ilegible");
check(leerLibro([{ nombre: "VACIA", celdas: [[null]] }]).hallazgos.some((h) => h.gravedad === "error" && /VACIA/.test(h.mensaje + (h.donde ?? ""))), "solapa sin bloques");
check(leerLibro([]).hallazgos.some((h) => h.gravedad === "error"), "libro sin solapas");

// ---- Tarea 2: armado y validación ----
const datosOk: Record<string, DatosPlan | undefined> = Object.fromEntries(
  planesDe(bloques).map((p) => [p.clave, { tipo: "I", comercializable: 1, tasaPorcentaje: 2.5 } as DatosPlan]),
);
check(planesDe(bloques).map((p) => p.clave).join() === "117252|Plan RG 750,120689|Plan EMI 500,120689|Plan EMI 550", "planes");
check(planesDe(bloques)[0].empresa === "BIENESTAR SALUD S.A" && planesDe(bloques)[0].plan === "Plan RG 750", "datos del plan");
check(clavePlan(117252, "Plan RG 750") === "117252|Plan RG 750", "clave del plan");
check(formatearTasa(2.5) === "0.025" && formatearTasa(0) === "0" && formatearTasa(100) === "1" && formatearTasa(10) === "0.1", "tasa");
check(formatearTasa(3.33) === "0.0333" && formatearTasa(0.1 + 0.2) === "0.003", "tasa sin errores de coma flotante");
const r = armarArchivos(bloques, datosOk, { periodoEsperado: 202612 });
check(r.hallazgos.filter((h) => h.gravedad === "error").length === 0, `sin errores: ${JSON.stringify(r.hallazgos)}`);
check(r.archivos.length === 2 && r.archivos[0].lineas.length === 30 && r.archivos[1].lineas.length === 30, "2 archivos de 30 líneas");
check(r.archivos[0].nombre === "cuadro_tarifario_117252_202612.csv" && r.archivos[1].nombre === "cuadro_tarifario_120689_202612.csv", "nombres de los archivos");
check(r.archivos[0].empresa === "BIENESTAR SALUD S.A" && r.archivos[0].rnemp === 117252 && r.archivos[0].periodo === 202612, "datos del archivo");
check(r.archivos[0].lineas[0] === `117252|202612||Plan RG 750|${(100000).toFixed(2)}|0|1|29|BUENOS AIRES|I|1|1|0.025|1`, `primera línea exacta: ${r.archivos[0].lineas[0]}`);
check(r.archivos[0].lineas.includes(`117252|202612||Plan RG 750|120000.56|0|30|39|${NOMBRE_CABA}|I|1|1|0.025|1`), "redondeo a 2 decimales");
check(r.archivos[0].lineas.some((l) => l.endsWith("|0") && l.includes("|90000.00|")), "Desregulados con modalidad 0");
check(r.archivos[1].lineas.some((l) => l.includes("|Plan EMI 500|") && l.includes("|CORDOBA|") && l.split("|")[11] === "0"), "Eminente sin copago");
check(r.archivos.every((a) => a.lineas.every((l) => l.split("|").length === 14 && /^[\x20-\x7E]+$/.test(l))), "14 campos ASCII");
check(r.archivos[0].contenido === r.archivos[0].lineas.join("\r\n") && !r.archivos[0].contenido.endsWith("\r\n"), "CRLF sin salto final");
// faltan datos de un plan
const sinUno = { ...datosOk, ["120689|Plan EMI 550"]: undefined };
check(armarArchivos(bloques, sinUno).hallazgos.some((h) => h.gravedad === "error" && /EMI 550/.test(h.mensaje)), "faltan datos del plan");
// tasa fuera de rango o inválida
check(armarArchivos(bloques, { ...datosOk, ["117252|Plan RG 750"]: { tipo: "I", comercializable: 1, tasaPorcentaje: 150 } }).hallazgos.some((h) => h.gravedad === "error"), "tasa > 100 %");
check(armarArchivos(bloques, { ...datosOk, ["117252|Plan RG 750"]: { tipo: "I", comercializable: 1, tasaPorcentaje: -1 } }).hallazgos.some((h) => h.gravedad === "error"), "tasa negativa");
check(armarArchivos(bloques, { ...datosOk, ["117252|Plan RG 750"]: { tipo: "I", comercializable: 1, tasaPorcentaje: NaN } }).hallazgos.some((h) => h.gravedad === "error"), "tasa no numérica");
// duplicado: el mismo bloque dos veces
check(armarArchivos([...bloques, bloques[0]], datosOk).hallazgos.some((h) => h.gravedad === "error" && /repet/i.test(h.mensaje)), "duplicado");
// valores inválidos que pueden venir del Excel
const conCero = bloques.map((b, i) => (i === 0 ? { ...b, precios: b.precios.map((p, j) => (j === 0 ? { ...p, valor: 0 } : p)) } : b));
check(armarArchivos(conCero, datosOk).hallazgos.some((h) => h.gravedad === "error" && /precio/i.test(h.mensaje)), "precio cero");
const edadMala = bloques.map((b, i) => (i === 0 ? { ...b, precios: b.precios.map((p, j) => (j === 0 ? { ...p, desde: 40, hasta: 30 } : p)) } : b));
check(armarArchivos(edadMala, datosOk).hallazgos.some((h) => h.gravedad === "error" && /edad/i.test(h.mensaje)), "edad desde > hasta");
const nombreLargo = bloques.map((b) => ({ ...b, precios: b.precios.map((p) => ({ ...p, plan: p.plan === "Plan RG 750" ? "X".repeat(51) : p.plan })) }));
const datosLargo = { ...datosOk, [`117252|${"X".repeat(51)}`]: { tipo: "I", comercializable: 1, tasaPorcentaje: 1 } as DatosPlan };
check(armarArchivos(nombreLargo, datosLargo).hallazgos.some((h) => h.gravedad === "error" && /50/.test(h.mensaje)), "nombre de más de 50");
const conTilde = bloques.map((b) => ({ ...b, precios: b.precios.map((p) => ({ ...p, plan: p.plan === "Plan RG 750" ? "Plan Básico|Plus" : p.plan })) }));
const datosTilde = { ...datosOk, ["117252|Plan Básico|Plus"]: { tipo: "P", comercializable: 0, tasaPorcentaje: 0 } as DatosPlan };
const rt = armarArchivos(conTilde, datosTilde);
const ct = rt.archivos[0]?.lineas[0]?.split("|") ?? [];
check(ct.length === 14 && ct[3] === "Plan Basico Plus" && ct.slice(9, 13).join() === "P,0,1,0", `nombre a ASCII y sin |: ${ct.join("|")}`);
// avisos
check(armarArchivos(bloques, datosOk, { periodoEsperado: 202701 }).hallazgos.some((h) => h.gravedad === "aviso" && /per[ií]odo/i.test(h.mensaje)), "período inesperado");
check(!r.hallazgos.some((h) => /per[ií]odo/i.test(h.mensaje)), "período esperado: sin aviso");
check(r.hallazgos.some((h) => h.gravedad === "aviso" && /EMI 550/.test(h.mensaje) && /60/.test(h.mensaje)), "aviso desregulados > directos");
check(r.hallazgos.filter((h) => h.gravedad === "aviso").length === 1, "un solo aviso en el ejemplo");
// errores no dejan archivos a medias
check(armarArchivos(bloques, sinUno).archivos.length === 0, "con errores no hay archivos");
// plan renombrado: los datos guardados no se le aplican
const renombrado = bloques.map((b) => ({ ...b, precios: b.precios.map((p) => ({ ...p, plan: p.plan.replace("RG 750", "RG 760") })) }));
check(armarArchivos(renombrado, datosOk).hallazgos.some((h) => h.gravedad === "error" && /RG 760/.test(h.mensaje)), "plan renombrado pide datos");
check(armarArchivos([], {}).hallazgos.some((h) => h.gravedad === "error"), "sin bloques: error");

// ---- Revisión final ----
// 1) Un error de lectura en una solapa bloquea TODAS las descargas (nada de CSV incompletos).
const conErrorLectura = ejemploDiciembre(); quitarFilaQueEmpiece(conErrorLectura, "EMINENTE", "RNEMP");
const rf = resultadoFinal(leerLibro(conErrorLectura), datosOk, { periodoEsperado: 202612 });
check(rf.archivos.length === 0 && rf.hallazgos.some((h) => h.gravedad === "error" && /RNEMP/.test(h.mensaje)), "error de lectura en una solapa: no hay archivos");
const unBloqueMalo = ejemploDiciembre(); ponerCelda(unBloqueMalo, "BIENESTAR", 5, 2, "");
check(resultadoFinal(leerLibro(unBloqueMalo), datosOk).archivos.length === 0, "precio vacío en Directos: tampoco sale Desregulados solo");
const rok = resultadoFinal(leerLibro(ejemploDiciembre()), datosOk, { periodoEsperado: 202612 });
check(rok.archivos.length === 2 && rok.hallazgos.filter((h) => h.gravedad === "aviso").length === 1, "sin errores: los 2 archivos y el aviso");
// 2) Columna con precio y sin nombre de plan: error, no se saltea.
const sinPlan = ejemploDiciembre(); ponerCelda(sinPlan, "BIENESTAR", 3, 4, null);
check(leerLibro(sinPlan).hallazgos.some((h) => h.gravedad === "error" && /plan/i.test(h.mensaje) && /fila 3/.test(h.donde ?? "")), "precio sin plan: error");
// 3) Bloque sin ningún pie seguido de otra empresa: no hereda el pie de la otra.
const sinPie: Hoja[] = [{ nombre: "X", celdas: [
  [null, "UNO S.A"], ["Nomina Directos - Vigencia Diciembre 2026"], ["DETALLE", "Plan A"], [null, "De 1 a 29 años"], ["Individual", 1000], [],
  [null, "DOS S.A"], ["Nomina Directos - Vigencia Diciembre 2026"], ["DETALLE", "Plan B"], [null, "De 1 a 29 años"], ["Individual", 2000], [],
  ["Córdoba"], ["Coseguro: SI"], ["Capitas: 0"], ["RNEMP 999999"],
] }];
const lsp = leerLibro(sinPie);
check(lsp.hallazgos.some((h) => h.gravedad === "error" && /RNEMP/.test(h.mensaje)) && lsp.bloques.every((b) => b.empresa === "DOS S.A"), "empresa nueva cierra el grupo sin pie");
// 4) Provincia desconocida: los bloques de ese pie no se usan.
check(leerLibro(provMala).bloques.every((b) => b.rnemp !== 117252), "provincia mala: bloques de ese pie descartados");
// 5) Filas vacías dentro del bloque: se saltean.
const conHuecos = ejemploDiciembre();
const hb = conHuecos.find((h) => h.nombre === "BIENESTAR")!;
hb.celdas.splice(2, 0, []); // fila vacía entre el título y DETALLE
hb.celdas.splice(5, 0, [null, null]); // otra entre rangos e Individual
const lh = leerLibro(conHuecos);
check(lh.hallazgos.filter((h) => h.gravedad === "error").length === 0 && lh.bloques.length === 6 && lh.bloques[0].precios.length === 5, `filas vacías dentro del bloque: ${JSON.stringify(lh.hallazgos)}`);
// 6) Menores de revisión: miles con coma, períodos flexibles, S.A.U., pie en 2 columnas y guion largo.
check(parsearValor("1,234") === 1234 && parsearValor("120,000") === 120000 && parsearValor("1,2,3") === null, "miles con coma y formato inválido");
check(
  parsearPeriodo("Nomina Directos - Diciembre de 2026") === 202612 &&
    parsearPeriodo("Nomina Directos - Vigencia: 12/2026") === 202612 &&
    parsearPeriodo("Nomina Directos - 01/12/2026") === 202612 &&
    parsearPeriodo("Plan 2026 - Vigencia Enero/2027") === 202701,
  "períodos con formatos alternativos",
);
const sauYDosCols: Hoja[] = [{ nombre: "SAU", celdas: [
  [null, "EJEMPLO SALUD S.A.U."], ["Nomina Directos - Diciembre de 2026"], ["DETALLE", "Plan A – Plus"], [null, "De 1 a 29 años"], ["Individual", "120,000"], [],
  ["Córdoba"], ["Coseguro:", "SI"], ["Capitas:", 0], ["RNEMP:", 111222],
] }];
const lsau = leerLibro(sauYDosCols);
check(
  lsau.hallazgos.length === 0 &&
    lsau.bloques.length === 1 &&
    lsau.bloques[0].empresa === "EJEMPLO SALUD S.A.U." &&
    lsau.bloques[0].copago === 1 &&
    lsau.bloques[0].capitas === 0 &&
    lsau.bloques[0].rnemp === 111222 &&
    lsau.bloques[0].precios[0].valor === 120000,
  `S.A.U. y pie en dos columnas: ${JSON.stringify(lsau.hallazgos)}`,
);
const rGuion = armarArchivos(lsau.bloques, { "111222|Plan A – Plus": { tipo: "I", comercializable: 1, tasaPorcentaje: 0 } });
check(rGuion.archivos[0]?.lineas[0]?.split("|")[3] === "Plan A - Plus", `guion largo pasado a ASCII: ${rGuion.archivos[0]?.lineas[0]}`);

// ---- Tarea 3: datos guardados en el navegador ----
const memoria = new Map<string, string>();
const falso = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v) };
Object.defineProperty(globalThis, "localStorage", { value: falso, configurable: true });
check(JSON.stringify(leerDatosGuardados()) === '{"datos":{},"disponible":true}', "sin nada guardado");
const g = { "117252|Plan RG 750": { tipo: "I", comercializable: 1, tasaPorcentaje: 2.5 } as DatosPlan };
check(guardarDatos(g) === true && JSON.stringify(leerDatosGuardados().datos) === JSON.stringify(g), "guarda y lee");
memoria.set(CLAVE_GUARDADO, "{roto");
check(JSON.stringify(leerDatosGuardados()) === '{"datos":{},"disponible":true}', "JSON roto: vacío");
memoria.set(CLAVE_GUARDADO, JSON.stringify({ a: { tipo: "X", comercializable: 1, tasaPorcentaje: 1 }, b: g["117252|Plan RG 750"], c: { tipo: "P", comercializable: 0, tasaPorcentaje: 500 } }));
check(Object.keys(leerDatosGuardados().datos).join() === "b", "descarta lo que no tiene forma de DatosPlan");
const roto = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("QuotaExceeded"); } };
Object.defineProperty(globalThis, "localStorage", { value: roto, configurable: true });
check(leerDatosGuardados().disponible === false && guardarDatos(g) === false, "sin localStorage: no se rompe");
Object.defineProperty(globalThis, "localStorage", { value: undefined, configurable: true });
check(leerDatosGuardados().disponible === false && guardarDatos(g) === false, "localStorage inexistente");

console.log(`\n${ok} pruebas OK, ${mal} fallas`);
if (mal > 0) process.exitCode = 1;
