import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parsearHoja, parsearImporte, parsearFechaHora, parsearControlado, sinDatosDeSalud, type Celda } from "./parsear";
import { solapasDemo } from "./demo";
import { configScript, leerSolapas, solapasDesdeRespuesta } from "./apps-script";

let ok = 0, mal = 0;
const check = (cond: boolean, msg: string) => { if (cond) ok++; else { mal++; console.log("FALLA:", msg); } };
const c = (t: string, link: string | null = null): Celda => ({ texto: t, link });

// Conversores
check(parsearImporte("$ 1.234.567,89") === 1234567.89, "importe con miles");
check(parsearImporte("$ 9,99") === 9.99, "importe chico");
check(parsearImporte("") === null && parsearImporte("$") === null, "importe vacío");
check(parsearFechaHora("05/11/2026 9:07") === "2026-11-05T09:07", "fecha y hora");
check(parsearFechaHora("basura") === null, "fecha inválida");
check(parsearControlado("Sí") === true && parsearControlado("SI") === true && parsearControlado("No") === false && parsearControlado("") === null && parsearControlado("revisar") === null, "controlado");

// Demo: 46 facturas de prestadores + 7 de droguerías
const demo = solapasDemo();
const p = parsearHoja("Prestadores", "Prestador", demo.Prestadores);
const d = parsearHoja("Droguerias", "Droguería", demo.Droguerias);
check(p.facturas.length === 46, `prestadores agrupados: ${p.facturas.length}`);
check(d.facturas.length === 7, `droguerías: ${d.facturas.length}`);
check(p.facturas.every((f) => f.lineas >= 1 && f.detalle!.length === f.lineas), "líneas de detalle");
check(p.facturas.reduce((n, f) => n + f.lineas, 0) === demo.Prestadores.length - 1, "todas las filas quedan en alguna factura");
check(p.facturas.every((f) => f.total !== null && f.linkPdf?.startsWith("https://")), "total y link en cada factura");
check(d.facturas.every((f) => f.lineas === 0), "droguerías sin detalle");

// Columnas en otro orden + fila de continuación sin número (mismo mail)
const filas: Celda[][] = [
  [c("Nro de Factura"), c("Total Facturado"), c("Prestador"), c("Cuit Prestador"), c("Fecha Email"), c("Afiliado"), c("Link al mail"), c("Controlado")],
  [c("00002-00000001"), c("$ 100,00"), c("Clinica X"), c("30-11111111-1"), c("01/11/2026 10:00"), c("A, B"), c("Abrir", "https://m/1"), c("Sí")],
  [c(""), c(""), c(""), c(""), c("01/11/2026 10:00"), c("C, D"), c("Abrir", "https://m/1"), c("No")],
  [c("00002-00000002"), c("$ 50,00"), c("Clinica X"), c("30111111111"), c("02/11/2026 11:00"), c(""), c("Abrir", "https://m/2"), c("")],
  [c(""), c(""), c(""), c(""), c(""), c(""), c(""), c("")],
  [c("00002-00000001"), c("$ 100,00"), c("Clinica X"), c("30111111111"), c("01/11/2026 10:00"), c("E, F"), c("Abrir", "https://m/1"), c("Sí")],
];
const r = parsearHoja("Prestadores", "Prestador", filas);
check(r.facturas.length === 2, `agrupado por CUIT+número y por mail: ${r.facturas.length}`);
check(r.facturas[0].lineas === 3 && r.facturas[0].controlado === false, "una fila 'No' deja la factura sin controlar");
check(r.facturas[0].cuit === "30111111111", "CUIT sin guiones");
check(r.facturas[1].lineas === 0 && r.facturas[1].total === 50, "factura sin detalle");
check(!("detalle" in sinDatosDeSalud(r.facturas[0])), "sin datos de salud");

// Falta una columna obligatoria
const sinTotal = parsearHoja("Prestadores", "Prestador", [[c("Fecha Email"), c("Prestador"), c("Cuit Prestador"), c("Nro de Factura")]]);
check(sinTotal.facturas.length === 0 && /Total Facturado/.test(sinTotal.avisos[0]), "avisa la columna que falta");

// ---------------------------------------------------------------------------
// Lectura por Apps Script
// ---------------------------------------------------------------------------

// Configuración
check(configScript({}) === null, "sin variables: datos de ejemplo");
check(configScript({ PLANILLA_SCRIPT_URL: "https://script.google.com/macros/s/AKfy_cb-1/exec" }) === null, "falta la clave: datos de ejemplo");
const URL_OK = "https://script.google.com/macros/s/AKfy_cb-1/exec";
check(configScript({ PLANILLA_SCRIPT_URL: URL_OK, PLANILLA_SCRIPT_CLAVE: "x".repeat(64) })?.url === URL_OK, "configuración completa");
for (const mala of ["http://script.google.com/macros/s/a/exec", "https://script.google.com.malo.com/macros/s/a/exec", "https://malo.com/?https://script.google.com/macros/s/a/exec", "https://script.google.com/macros/s/a/dev"]) {
  let tiro = false;
  try { configScript({ PLANILLA_SCRIPT_URL: mala, PLANILLA_SCRIPT_CLAVE: "x".repeat(64) }); } catch { tiro = true; }
  check(tiro, `rechaza la URL ${mala} (no le manda la clave)`);
}

// Respuesta del script
const r1 = solapasDesdeRespuesta({ ok: true, solapas: { Prestadores: [["Link al PDF", "Total"], [["Ver PDF", "https://drive/1"], "$ 10,00"], [["Ver", "javascript:alert(1)"], null]] } });
check(r1.Prestadores[1][0].link === "https://drive/1" && r1.Prestadores[1][0].texto === "Ver PDF", "lee celda con enlace");
check(r1.Prestadores[1][1].texto === "$ 10,00" && r1.Prestadores[1][1].link === null, "lee celda sin enlace");
check(r1.Prestadores[2][0].link === null && r1.Prestadores[2][1].texto === "", "descarta enlaces que no son http(s) y celdas nulas");
const falla = (j: unknown, patron: RegExp) => { try { solapasDesdeRespuesta(j); return false; } catch (e) { return patron.test((e as Error).message); } };
check(falla({ ok: false, error: "no_autorizado" }, /rechazó la clave/), "clave rechazada: mensaje claro");
check(falla({ ok: false, error: "no_se_pudo_leer" }, /acceso/), "sin acceso a la planilla: mensaje claro");
check(falla({ ok: true }, /solapas/) && falla(null, /inesperado/) && falla("hola", /inesperado/), "respuestas raras no rompen");

// El script de verdad (apps-script/Lector.gs), corrido con una planilla simulada.
const RUTA_GS = process.env.LECTOR_GS ?? "../../apps-script/Lector.gs";
const CLAVE = "c".repeat(64);
const celdaRica = (link: string | null, tramos: (string | null)[] = []) => ({ getLinkUrl: () => link, getRuns: () => tramos.map((u) => ({ getLinkUrl: () => u })) });
const hojas: Record<string, { textos: string[][]; ricos: unknown[][]; formulas: string[][] }> = {
  Prestadores: {
    textos: [["Fecha Email", "Prestador", "Cuit Prestador", "Nro de Factura", "Total Facturado", "Link al PDF", "Link al mail", "Afiliado"],
             ["11/11/2026 10:00", "Clínica Inventada SA", "30-11111111-1", "00001-00000001", "$ 1.500,50", "Ver PDF", "Abrir", "Persona Inventada"],
             ["11/11/2026 10:00", "", "30-11111111-1", "00001-00000001", "", "", "", "Otra Persona Inventada"]],
    ricos: [[null, null, null, null, null, null, null, null],
            [celdaRica(null), celdaRica(null), null, null, null, celdaRica("https://drive.example/pdf1"), celdaRica(null, [null, "https://mail.example/m1"]), null],
            [null, null, null, null, null, null, null, null]],
    formulas: [["", "", "", "", "", "", "", ""], ["", "", "", "", "", "", "", ""], ["", "", "", "", "", "", "", ""]],
  },
  Droguerias: {
    textos: [["Fecha Email", "Prestador", "Cuit Prestador", "Nro de Factura", "Total Facturado", "Link al PDF"], ["12/11/2026 09:30", "Droguería Inventada", "30-22222222-2", "00002-00000009", "$ 99,00", "PDF"]],
    ricos: [[null, null, null, null, null, null], [null, null, null, null, null, null]],
    formulas: [["", "", "", "", "", ""], ["", "", "", "", "", '=HYPERLINK("https://drive.example/pdf2";"PDF")']],
  },
  Registro: { textos: [["secreto"]], ricos: [[null]], formulas: [[""]] },
};
const pedidas: string[] = [];
const propiedades: Record<string, string> = { CLAVE, ID_PLANILLA: "id-inventado" };
const entorno = vm.createContext({
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => propiedades[k] ?? null, setProperty: (k: string, v: string) => { propiedades[k] = v; } }) },
  SpreadsheetApp: { openById: (id: string) => { if (id !== "id-inventado") throw new Error("sin acceso"); return { getName: () => "Facturas", getSheetByName: (n: string) => { pedidas.push(n); const h = hojas[n]; return h ? { getLastRow: () => h.textos.length, getDataRange: () => ({ getDisplayValues: () => h.textos, getRichTextValues: () => h.ricos, getFormulas: () => h.formulas }) } : null; } }; } },
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t: string) => ({ setMimeType: () => ({ texto: t }) }) },
  Utilities: { getUuid: () => "0123abcd-0123-4abc-8abc-0123456789ab" },
  Logger: { log: () => {} },
});
vm.runInContext(readFileSync(RUTA_GS, "utf8") + "\n;globalThis.doPost = doPost; globalThis.doGet = doGet; globalThis.crearClave = crearClave;", entorno);
const gs = entorno as unknown as { doPost: (e: unknown) => { texto: string }; doGet: () => { texto: string }; crearClave: () => void };
const llamar = (cuerpo: string) => JSON.parse(gs.doPost({ postData: { contents: cuerpo } }).texto);

for (const [nombre, cuerpo] of [["sin clave", "{}"], ["clave equivocada", JSON.stringify({ clave: "d".repeat(64) })], ["clave más corta", JSON.stringify({ clave: CLAVE.slice(0, 63) })], ["cuerpo ilegible", "no es json"], ["clave como número", JSON.stringify({ clave: 123 })]] as const) {
  const r = llamar(cuerpo);
  check(r.ok === false && r.error === "no_autorizado" && r.solapas === undefined, `el script no devuelve datos: ${nombre}`);
}
check(JSON.parse(gs.doGet().texto).ok === false, "abrir el link en el navegador no devuelve datos");
check(pedidas.length === 0, "sin clave válida el script ni siquiera abre la planilla");

const buena = llamar(JSON.stringify({ clave: CLAVE, solapas: ["Registro"] }));
check(buena.ok === true && Object.keys(buena.solapas).join() === "Prestadores,Droguerias", "con la clave devuelve solo las dos solapas permitidas");
check(!JSON.stringify(buena).includes("secreto"), "no devuelve otras solapas aunque se pidan");

// De punta a punta: script -> portal -> facturas
const delScript = solapasDesdeRespuesta(buena);
const fp = parsearHoja("Prestadores", "Prestador", delScript.Prestadores);
check(fp.facturas.length === 1 && fp.facturas[0].total === 1500.5 && fp.facturas[0].lineas === 2, "punta a punta: una factura de dos filas");
check(fp.facturas[0].linkPdf === "https://drive.example/pdf1" && fp.facturas[0].linkMail === "https://mail.example/m1", "punta a punta: enlaces directo y por tramos");
const fd = parsearHoja("Droguerias", "Droguería", delScript.Droguerias);
check(fd.facturas[0]?.linkPdf === "https://drive.example/pdf2", "punta a punta: enlace de fórmula HYPERLINK");

// Clave del script
propiedades.CLAVE = "corta";
check(llamar(JSON.stringify({ clave: "corta" })).ok === false, "una clave corta en el script no habilita nada");
gs.crearClave();
check(propiedades.CLAVE.length === 64 && /^[0-9a-f]+$/.test(propiedades.CLAVE), "crearClave guarda una clave de 64 caracteres");
propiedades.CLAVE = CLAVE;

// Llamada del portal al script (red simulada)
const fetchReal = globalThis.fetch;
const cfg = { url: URL_OK, clave: CLAVE };
let visto: { url: string; init: RequestInit } | null = null;
const simular = (resp: () => Response | Promise<Response>) => { globalThis.fetch = (async (u: string, init: RequestInit) => { visto = { url: String(u), init }; return resp(); }) as typeof fetch; };
const mensaje = async () => { try { await leerSolapas(cfg); return ""; } catch (e) { return (e as Error).message; } };

simular(() => new Response(gs.doPost({ postData: { contents: String(visto!.init.body) } }).texto));
const leidas = await leerSolapas(cfg);
check(leidas.Prestadores.length === 3 && leidas.Droguerias.length === 2, "el portal lee lo que devuelve el script");
check(visto!.init.method === "POST" && !visto!.url.includes(CLAVE) && JSON.parse(String(visto!.init.body)).clave === CLAVE, "la clave viaja en el cuerpo, no en el link");
simular(() => new Response("<html>Iniciar sesión</html>"));
check(/Cualquier usuario/.test(await mensaje()), "página de login en vez de datos: mensaje claro");
simular(() => new Response("x", { status: 500 }));
check(/HTTP 500/.test(await mensaje()), "error del servidor: mensaje claro");
simular(() => { throw new Error("red caída " + CLAVE); });
const m = await mensaje();
check(/No se pudo conectar/.test(m) && !m.includes(CLAVE), "sin red: mensaje claro y sin la clave");
globalThis.fetch = fetchReal;

console.log(`\n${ok} pruebas OK, ${mal} fallas`);
