// Pruebas de la sección Acerca del portal y sus accesos (sin navegador ni red).
import { TEXTOS } from "../../src/lib/acerca/textos";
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

// 1. Sección registrada en el marco (encabezado sí, pestaña superior no).
const seccion = seccionDe("/acerca");
check(seccion.ruta === "/acerca", "ruta /acerca");
check(seccion.titulo === "Acerca del portal", "título Acerca del portal");
check(seccion.grupo === "Portal empleados", "grupo Portal empleados");
check(seccion.icono === "info", "ícono info");
check(seccion.enMenu === false, "no va en menú superior (Opción B)");
check(seccion.condicion === "activo", "condición activo");

// 2. Permisos de visibilidad y foco en el menú.
check(puedeVer(seccion, { esAdmin: false, cargaRecibos: false, habilitaVencidas: false, activo: true }), "activo ve /acerca");
check(!puedeVer(seccion, { esAdmin: false, cargaRecibos: false, habilitaVencidas: false, activo: false }), "inactivo no ve /acerca");

const grupos = gruposDelMenu({ esAdmin: true, cargaRecibos: true, habilitaVencidas: true, activo: true });
const rutasMenu = grupos.flatMap((g) => g.secciones.map((s) => s.ruta));
check(!rutasMenu.includes("/acerca"), "gruposDelMenu no incluye /acerca");
check(rutaActivaDelMenu("/acerca") === null, "rutaActivaDelMenu(/acerca) es null");

// 3. Ambos desarrolladores exactamente al mismo nivel.
check(TEXTOS.autores.length === 2, "dos autores");
check(TEXTOS.autores[0]?.nombre === "Baltazar Vila" && TEXTOS.autores[0]?.iniciales === "BV", "Baltazar Vila (BV)");
check(TEXTOS.autores[1]?.nombre === "Agustín Villegas" && TEXTOS.autores[1]?.iniciales === "AV", "Agustín Villegas (AV)");
check(TEXTOS.rolAutor === "Desarrollo integral · Área de Sistemas", "rol único compartido");
check(TEXTOS.desarrolloDetalle.includes("en conjunto"), "descripción conjunta");
check(TEXTOS.loginFirma.includes("Baltazar Vila") && TEXTOS.loginFirma.includes("Agustín Villegas"), "firma de login nombra a ambos");
check(TEXTOS.pieMenuAutores.includes("Baltazar Vila") && TEXTOS.pieMenuAutores.includes("Agustín Villegas"), "pie de menú nombra a ambos");
check(TEXTOS.modulos.length === 4, "cuatro módulos en Acerca");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
