// Pruebas de la lógica pura del aviso push diario de Coberturas especiales
// (supabase/functions/_shared/aviso-coberturas.ts). Sin base, red ni reloj.
import {
  armarAvisoCoberturas,
  esSuscripcionVencida,
  fechaArgentina,
  LARGO_MINIMO_SECRETO,
  mismosBytes,
  secretoConfigurado,
  secretoCorrecto,
  TAG_AVISO,
  URL_AVISO,
} from "./aviso-coberturas";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- el día de Argentina (UTC-3, sin horario de verano) ---
check(fechaArgentina(new Date("2026-12-03T02:59:00Z")) === "2026-12-02", "02:59 UTC del 3 todavía es el 2 en Argentina");
check(fechaArgentina(new Date("2026-12-03T03:00:00Z")) === "2026-12-03", "03:00 UTC del 3 ya es el 3 en Argentina");
check(fechaArgentina(new Date("2026-12-02T11:00:00Z")) === "2026-12-02", "el cron de las 11:00 UTC es las 8:00 del mismo día");
check(fechaArgentina(new Date("2027-01-01T02:30:00Z")) === "2026-12-31", "año nuevo en UTC sigue siendo 31/12 en Argentina");
check(fechaArgentina(new Date("2028-03-01T01:00:00Z")) === "2028-02-29", "bisiesto: 01:00 UTC del 1/3 es el 29/02");
check(fechaArgentina(new Date("2026-07-15T12:00:00Z")) === "2026-07-15", "en julio tampoco hay horario de verano");
check(/^\d{4}-\d{2}-\d{2}$/.test(fechaArgentina(new Date("2026-01-05T15:00:00Z"))), "formato AAAA-MM-DD con ceros");

// --- el contenido del push ---
check(armarAvisoCoberturas(0) === null, "con 0 no se manda nada");
check(armarAvisoCoberturas(-3) === null, "un número negativo no manda nada");
check(armarAvisoCoberturas(2.5) === null, "un número con decimales no manda nada");
check(armarAvisoCoberturas(null) === null && armarAvisoCoberturas("5") === null && armarAvisoCoberturas(undefined) === null,
  "si la base no devuelve un número, no se manda nada");
check(armarAvisoCoberturas(Number.NaN) === null, "NaN no manda nada");
const uno = armarAvisoCoberturas(1);
check(uno?.body === "Tenés 1 formulario de cronicidad vencido o por vencer", "singular con 1");
const varios = armarAvisoCoberturas(7);
check(varios?.body === "Tenés 7 formularios de cronicidad vencidos o por vencer", "plural con 7");
check(varios?.url === "/coberturas/vencimientos" && URL_AVISO === "/coberturas/vencimientos", "abre la bandeja de vencimientos");
check(varios?.tag === TAG_AVISO && TAG_AVISO === "coberturas-vencimientos", "tag propio: un aviso nuevo reemplaza al de ayer");
check(!!varios && Object.keys(varios).sort().join() === "body,tag,title,url", "solo title, body, tag y url (lo que lee public/sw.js)");
check(!!varios && !/\d{7,}/.test(JSON.stringify(varios)), "el push no lleva DNI ni números largos");
check(varios?.title === "Coberturas especiales", "título sin datos de salud");

// --- suscripciones vencidas ---
check(esSuscripcionVencida(404) && esSuscripcionVencida(410), "404 y 410 borran la suscripción");
check(!esSuscripcionVencida(500) && !esSuscripcionVencida(429) && !esSuscripcionVencida(undefined) && !esSuscripcionVencida("410"),
  "otros errores no la borran");

// --- secreto del cron ---
const bien = "a".repeat(LARGO_MINIMO_SECRETO);
check(LARGO_MINIMO_SECRETO >= 32, "el secreto pide 32 caracteres o más");
check(!secretoConfigurado(undefined) && !secretoConfigurado(null) && !secretoConfigurado(""), "sin secreto configurado no abre");
check(!secretoConfigurado("a".repeat(LARGO_MINIMO_SECRETO - 1)), "un secreto corto se considera mal cargado");
check(secretoConfigurado(bien), "un secreto largo está configurado");
check(mismosBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), "mismosBytes: iguales");
check(!mismosBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), "mismosBytes: el último distinto");
check(!mismosBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), "mismosBytes: distinto largo");
check(!mismosBytes(new Uint8Array([]), new Uint8Array([])), "mismosBytes: vacíos no cuentan como iguales");

const main = async () => {
  check(await secretoCorrecto(bien, bien), "el secreto correcto pasa");
  check(!(await secretoCorrecto("b".repeat(LARGO_MINIMO_SECRETO), bien)), "otro secreto no pasa");
  check(!(await secretoCorrecto(bien + "x", bien)), "el secreto con algo de más no pasa");
  check(!(await secretoCorrecto(bien.slice(1), bien)), "el secreto con algo de menos no pasa");
  check(!(await secretoCorrecto(null, bien)) && !(await secretoCorrecto("", bien)), "sin header no pasa");
  check(!(await secretoCorrecto("", "")), "vacío contra vacío no pasa (falla cerrado)");
  check(!(await secretoCorrecto("corto", "corto")), "con el secreto configurado corto no pasa nadie, ni con el mismo");
  check(!(await secretoCorrecto(bien, undefined)), "sin secreto configurado no pasa nadie");

  console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
  if (fallas) process.exit(1);
};
main();
