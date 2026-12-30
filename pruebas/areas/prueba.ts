// Pruebas de las reglas puras de Áreas (02/12): nombre, repetidos y aviso de uso. Sin base ni red.
import { buscarRepetida, claveNombre, limpiarNombre, resumenUso, soloExistentes, textoUso, validarNombre } from "./reglas";
import { TEXTOS_AREAS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- limpiarNombre ---
check(limpiarNombre("  Info   /  Afiliaciones ") === "Info / Afiliaciones", "limpiar: bordes y espacios dobles");
check(limpiarNombre(undefined) === "" && limpiarNombre(3) === "", "limpiar: si no es texto, vacío");
check(limpiarNombre("   ") === "", "limpiar: solo espacios queda vacío");

// --- validarNombre (de 2 a 60 caracteres, como char_length de la base) ---
check(validarNombre("") === TEXTOS_AREAS.nombreCorto && validarNombre("A") === TEXTOS_AREAS.nombreCorto, "validar: menos de 2");
check(validarNombre("RR") === null, "validar: 2 alcanza");
check(validarNombre("x".repeat(60)) === null && validarNombre("x".repeat(61)) === TEXTOS_AREAS.nombreLargo, "validar: hasta 60");
check(validarNombre("😀".repeat(60)) === null, "validar: cuenta caracteres, no unidades UTF-16");

// "General" es el grupo del Inicio de las herramientas sin área: no puede ser un área.
check(validarNombre("General") === TEXTOS_AREAS.reservado && validarNombre("GENERAL") === TEXTOS_AREAS.reservado, "validar: General está reservado");
check(validarNombre("Generales") === null, "validar: otro nombre que empieza igual, sí");

// --- soloExistentes (guardar una ficha abierta después de que otro borró un área) ---
check(soloExistentes([3, 1, 7], [1, 2, 3]).join(",") === "3,1", "existentes: saca las áreas borradas y deja las demás");
check(soloExistentes([], [1]).length === 0 && soloExistentes([5], []).length === 0, "existentes: vacíos");

// --- claveNombre / buscarRepetida ---
check(claveNombre("Facturación") === claveNombre("FACTURACION"), "clave: sin tildes ni mayúsculas");
const areas = [
  { id: 1, nombre: "Facturación" },
  { id: 2, nombre: "Legales" },
];
check(buscarRepetida("facturacion", areas)?.id === 1, "repetida: encuentra con otra escritura");
check(buscarRepetida("Sistemas", areas) === null, "repetida: nombre nuevo");
check(buscarRepetida("FACTURACIÓN", areas, 1) === null, "repetida: renombrarse a sí misma con otra escritura");
check(buscarRepetida("legales", areas, 1)?.id === 2, "repetida: renombrar a una que es de otra");

// --- resumenUso / textoUso ---
const uso = resumenUso(1, [[1, 2], [2], [1]], [
  { nombre: "Planilla", areaId: 1 },
  { nombre: "Convertidor", areaId: 1 },
  { nombre: "Otra", areaId: 2 },
  { nombre: "Suelta", areaId: null },
]);
check(uso.personas === 2 && uso.herramientas.join("|") === "Convertidor|Planilla", "uso: cuenta personas y ordena herramientas");
check(
  textoUso(uso).join(" ") === "La tienen 2 personas. Estas herramientas pasan a General: Convertidor, Planilla.",
  "uso: texto completo",
);
check(textoUso({ personas: 1, herramientas: [] }).join(" ") === "La tiene 1 persona.", "uso: singular, sin herramientas");
check(textoUso({ personas: 0, herramientas: ["X"] }).join(" ") === "Estas herramientas pasan a General: X.", "uso: solo herramientas");
check(textoUso({ personas: 0, herramientas: [] }).join(" ") === "Nadie la usa.", "uso: nadie");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
