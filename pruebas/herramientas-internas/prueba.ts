// Pruebas de Coberturas especiales como herramienta del inicio (sin navegador ni red).
import { conHerramientasInternas, SLUG_AUTORIZAR_FORMULARIOS, SLUG_COBERTURAS } from "../../src/lib/herramientas-internas";
import { gruposDelMenu, puedeVer, rutaActivaDelMenu, seccionDe } from "../../src/lib/marco/secciones";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

const base = { esAdmin: false, cargaRecibos: false, habilitaVencidas: false, gestionaCoberturas: false, activo: true, presenciaActiva: false };
const real = { id: 7, slug: "facturas", nombre: "Facturas", descripcion: null, tipo: "interna" as const, configurada: true, area: null };

// 1. Solo con el permiso aparece entre "tus herramientas"; ser admin no alcanza.
check(conHerramientasInternas([real], { gestionaCoberturas: false }).length === 1, "sin permiso no se suma");
const con = conHerramientasInternas([real], { gestionaCoberturas: true });
check(con.length === 2 && con[0] === real, "con permiso se suma al final, sin tocar las demás");
const cob = con[1];
check(cob.slug === SLUG_COBERTURAS && cob.nombre === "Coberturas especiales", "nombre y slug");
check(cob.destinoDirecto === "/coberturas" && cob.configurada && cob.tipo === "interna", "lleva directo a /coberturas");
check(!con.some((h) => h !== cob && h.id === cob.id), "su id no choca con los de la tabla");

// 2. Ya no sale en el menú lateral, ni para admin con el permiso.
const rutas = (p: typeof base) => gruposDelMenu(p).flatMap((g) => g.secciones.map((s) => s.ruta));
check(!rutas({ ...base, esAdmin: true, gestionaCoberturas: true }).includes("/coberturas"), "no está en el menú");
check(!gruposDelMenu({ ...base, esAdmin: true, gestionaCoberturas: true }).some((g) => g.grupo === "Administración" && g.secciones.some((s) => s.titulo === "Coberturas especiales")), "no está en Administración");

// 3. Encabezado y foco: sigue con título propio y marca "Inicio" (se abre desde ahí).
const s = seccionDe("/coberturas/pedidos");
check(s.ruta === "/coberturas" && s.titulo === "Coberturas especiales" && s.grupo === "Herramientas", "título en el encabezado");
check(rutaActivaDelMenu("/coberturas/vencimientos") === "/", "marca Inicio");
check(puedeVer(s, { ...base, gestionaCoberturas: true }) && !puedeVer(s, { ...base, esAdmin: true }), "la sección sigue atada al permiso");

// 4. Tarjeta "Autorizar formularios": solo con autoriza_formularios, fuera de /coberturas, con los pendientes.
const medico = conHerramientasInternas([real], { gestionaCoberturas: false, autorizaFormularios: true, pendientesFormularios: 3 });
const tarjeta = medico.find((h) => h.slug === SLUG_AUTORIZAR_FORMULARIOS);
check(medico.length === 2 && !!tarjeta && tarjeta.nombre === "Autorizar formularios" && tarjeta.destinoDirecto === "/autorizaciones", "el médico ve su tarjeta, que lleva a /autorizaciones");
check(tarjeta?.nota === "3 pendientes" && !medico.some((h) => h.slug === SLUG_COBERTURAS), "con la cantidad de pendientes, sin abrir Coberturas");
check(conHerramientasInternas([real], { gestionaCoberturas: true, autorizaFormularios: false }).length === 2 && conHerramientasInternas([real], { gestionaCoberturas: true }).every((h) => h.slug !== SLUG_AUTORIZAR_FORMULARIOS), "sin autoriza_formularios no hay tarjeta, aunque gestione coberturas");
check(conHerramientasInternas([real], { gestionaCoberturas: false, autorizaFormularios: true, pendientesFormularios: 0 }).at(-1)?.nota === "Sin pendientes" && conHerramientasInternas([real], { gestionaCoberturas: false, autorizaFormularios: true, pendientesFormularios: null }).at(-1)?.nota === undefined, "sin pendientes lo dice; si no se pudo leer, no inventa un número");
check(conHerramientasInternas([real], { gestionaCoberturas: true, autorizaFormularios: true }).length === 3, "con los dos permisos aparecen las dos");
const sec = seccionDe("/autorizaciones/12");
check(sec.titulo === "Autorizar formularios" && sec.grupo === "Herramientas" && !sec.enMenu && rutaActivaDelMenu("/autorizaciones") === "/" && !rutas({ ...base, esAdmin: true }).includes("/autorizaciones"), "título en el encabezado, marca Inicio y no está en el menú");
check(!sec.titulo.includes("12") && puedeVer(sec, base), "el título no lleva el id de la solicitud");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
