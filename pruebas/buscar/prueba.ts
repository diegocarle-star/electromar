// Pruebas de las funciones puras del buscador (pedido de Baltazar, F3). Sin base ni red.
import { agrupar, hrefDeResultado, hrefHerramienta, normalizar, normalizarConsulta, resaltar, type Resultado } from "./formato";
import { ORDEN_TIPOS, TEXTOS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};
const marcas = (texto: string, q: string) =>
  resaltar(texto, q)
    .map((s) => (s.marca ? `[${s.texto}]` : s.texto))
    .join("");

// --- normalizar (igual que private.normalizar de la base) ---
check(normalizar("Árbol Ñandú ÜBER") === "arbol nandu uber", "normalizar: minúsculas y sin tildes, ñ y ü");
check(normalizar("Trámite 1234") === "tramite 1234", "normalizar: números y espacios quedan");
check(normalizar("canción") .length === "canción".length, "normalizar: no cambia el largo");

// --- la consulta ---
check(normalizarConsulta("  hola   mundo ") === "hola mundo", "consulta: saca espacios de más");
check(normalizarConsulta("a") === null && normalizarConsulta(" a ") === null, "consulta: 1 letra no alcanza");
check(normalizarConsulta("ab") === "ab", "consulta: 2 letras sí");
check(normalizarConsulta("x".repeat(80)) !== null && normalizarConsulta("x".repeat(81)) === null, "consulta: hasta 80");
check(normalizarConsulta(undefined) === null && normalizarConsulta(["a", "b"]) === null, "consulta: si no es texto, nada");
check(normalizarConsulta("50%") === "50%" && normalizarConsulta("a_b") === "a_b", "consulta: los comodines quedan como letras (la base los escapa)");

// --- a dónde lleva cada resultado ---
const r = (tipo: Resultado["tipo"], mio = false) => ({ tipo, id: 7, mio });
check(hrefDeResultado(r("tarea", true), false) === "/tareas/7", "href: tarea propia de un empleado");
check(hrefDeResultado(r("tarea", false), true) === "/admin/tareas/7", "href: tarea ajena, para un admin, a su panel");
check(hrefDeResultado(r("tarea", true), true) === "/tareas/7", "href: tarea propia de un admin, como empleado");
check(hrefDeResultado(r("tarea", false), false) === "/tareas/asignadas/7", "href: tarea ajena para quien no es admin (la creó él) a Asignadas");
check(hrefDeResultado(r("consulta", true), false) === "/consultas/7", "href: consulta propia");
check(hrefDeResultado(r("consulta", false), true) === "/admin/reportes/7", "href: consulta ajena para un admin");
check(hrefDeResultado(r("comunicado"), false) === "/novedades/7" && hrefDeResultado(r("comunicado"), true) === "/admin/novedades/comunicados/7", "href: comunicado");
check(hrefDeResultado(r("capacitacion"), false) === "/capacitaciones/7" && hrefDeResultado(r("capacitacion"), true) === "/admin/capacitaciones/7", "href: capacitación");

check(hrefDeResultado({ tipo: "herramienta", id: 3, mio: false, slug: "facturas-portal" }, false) === "/ir/facturas-portal", "href: herramienta por /ir/<slug> (empleado)");
check(hrefDeResultado({ tipo: "herramienta", id: 3, mio: false, slug: "facturas-portal" }, true) === "/ir/facturas-portal", "href: herramienta igual para un admin (no hay panel aparte)");
check(hrefDeResultado({ tipo: "herramienta", id: 3, mio: false }, false) === "/", "href: herramienta sin slug cae al inicio");
check(hrefHerramienta("convertidor") === "/ir/convertidor", "hrefHerramienta: el mismo enlace que usa el inicio");

// --- resaltar (sin HTML) ---
check(marcas("Revisar trámite 1234", "tramite") === "Revisar [trámite] 1234", "resaltar: sin tilde encuentra con tilde (y respeta el original)");
check(marcas("Pedido URGENTE y urgente", "Urgente") === "Pedido [URGENTE] y [urgente]", "resaltar: sin importar mayúsculas, todas las veces");
check(marcas("Descuento del 50% hoy", "50%") === "Descuento del [50%] hoy", "resaltar: el % es una letra más");
check(marcas("a_b y axb", "a_b") === "[a_b] y axb", "resaltar: el _ no es comodín");
check(marcas("Nada que ver", "zzz") === "Nada que ver", "resaltar: si no está, el texto entero sin marca");
check(marcas("😀 café 😀", "cafe") === "😀 [café] 😀", "resaltar: con emojis las posiciones siguen bien");
check(resaltar("<script>x</script>", "script").every((s) => typeof s.texto === "string"), "resaltar: devuelve texto (React lo escapa), nunca HTML");

// --- agrupar ---
const res = (tipo: Resultado["tipo"], id: number): Resultado => ({ tipo, id, titulo: "", extracto: "", fecha: "2026-11-28T12:00:00Z", mio: false });
const grupos = agrupar([res("comunicado", 1), res("tarea", 2), res("tarea", 3), res("capacitacion", 4)], ORDEN_TIPOS);
check(grupos.map((g) => `${g.tipo}:${g.items.length}`).join() === "tarea:2,comunicado:1,capacitacion:1", "agrupar: en orden y sin grupos vacíos");
const conHerramienta = agrupar([res("capacitacion", 4), res("tarea", 2), res("herramienta", 9), res("herramienta", 8)], ORDEN_TIPOS);
check(conHerramienta.map((g) => `${g.tipo}:${g.items.length}`).join() === "herramienta:2,tarea:1,capacitacion:1", "agrupar: las herramientas van primero");
check(ORDEN_TIPOS[0] === "herramienta" && ORDEN_TIPOS.length === 5, "orden: herramienta primero y los 5 tipos");
check(TEXTOS.resultados(1, "x") === "1 resultado para “x”" && TEXTOS.resultados(3, "x") === "3 resultados para “x”", "textos: singular y plural");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
