// Pruebas de las funciones puras de Consultas (sin base ni red).
import {
  codigoDeError,
  esperaRespuesta,
  etiquetaAutor,
  ladoDeMensaje,
  largo,
  limpiarTexto,
  mensajesParaChat,
  numeroConsulta,
  primeraLinea,
  sinLeerAdmin,
  tieneRespuestaNueva,
  validarTexto,
} from "./formato";
import { cantidadMensajes, ERRORES_CONSULTA, TEXTOS } from "./textos";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- De qué lado va cada burbuja ---
check(ladoDeMensaje(false, "empleado") === "propio", "empleado: lo suyo va a la derecha");
check(ladoDeMensaje(true, "empleado") === "ajeno", "empleado: lo del admin va a la izquierda");
check(ladoDeMensaje(true, "admin") === "propio", "admin: lo de los admins va a la derecha");
check(ladoDeMensaje(false, "admin") === "ajeno", "admin: lo del empleado va a la izquierda");

// --- Nombre arriba de la burbuja ---
const YO = "yo";
const deEmpleado = { deAdmin: false, autorId: "e1", autorNombre: "Laura Gómez", autorUsuario: "laura" };
const deMiAdmin = { deAdmin: true, autorId: YO, autorNombre: "Ana Admin", autorUsuario: "ana" };
const deOtroAdmin = { deAdmin: true, autorId: "a2", autorNombre: "Beto Admin", autorUsuario: "beto" };
check(etiquetaAutor(deEmpleado, "empleado", "e1") === null, "empleado: sus mensajes no llevan nombre");
check(etiquetaAutor(deOtroAdmin, "empleado", "e1") === "Beto Admin", "empleado: ve el nombre de quien respondió");
check(etiquetaAutor(deEmpleado, "admin", YO) === "Laura Gómez", "admin: ve el nombre del empleado");
check(etiquetaAutor(deMiAdmin, "admin", YO) === null, "admin: sus propios mensajes no llevan nombre");
check(etiquetaAutor(deOtroAdmin, "admin", YO) === "Beto Admin", "admin: ve el nombre de otro admin de su lado");
check(etiquetaAutor({ ...deEmpleado, autorNombre: null }, "admin", YO) === "laura", "sin nombre, usa el usuario");
check(
  etiquetaAutor({ ...deEmpleado, autorId: null, autorNombre: null, autorUsuario: null }, "admin", YO) === TEXTOS.usuarioBorrado,
  "sin foto de un empleado: 'Usuario borrado'",
);
check(
  etiquetaAutor({ ...deOtroAdmin, autorId: null, autorNombre: null, autorUsuario: null }, "empleado", "e1") === TEXTOS.administracion,
  "sin foto de un admin: 'Administración'",
);

// --- Respuesta sin leer ---
const t = (min: number) => new Date(Date.UTC(2026, 10, 17, 15, min)).toISOString();
check(!tieneRespuestaNueva({ ultimoMensajeDe: "empleado", ultimoMensajeEn: t(10), vistoPorAutorEn: null }), "si lo último es del empleado, no hay nada nuevo");
check(tieneRespuestaNueva({ ultimoMensajeDe: "admin", ultimoMensajeEn: t(10), vistoPorAutorEn: null }), "respuesta de admin y nunca la abrió: nueva");
check(tieneRespuestaNueva({ ultimoMensajeDe: "admin", ultimoMensajeEn: t(10), vistoPorAutorEn: t(5) }), "respuesta después de la última vez que la abrió: nueva");
check(!tieneRespuestaNueva({ ultimoMensajeDe: "admin", ultimoMensajeEn: t(10), vistoPorAutorEn: t(12) }), "la abrió después de la respuesta: leída");
check(
  !tieneRespuestaNueva({ ultimoMensajeDe: "admin", ultimoMensajeEn: "2026-11-17T15:10:00.123456+00:00", vistoPorAutorEn: "2026-11-17T15:10:00.5+00:00" }),
  "entiende las fechas como las devuelve la base (microsegundos, +00:00)",
);

// --- Espera respuesta (para los admins) ---
// --- Mensajes listos para dibujar en el chat ---
{
  const crudos = [
    { id: 1, autorId: "e1", autorUsuario: "laura", autorNombre: "Laura Gómez", deAdmin: false, texto: "Hola", creadoEn: "2026-11-25T14:00:00Z" },
    { id: 2, autorId: "a2", autorUsuario: "beto", autorNombre: "Beto Admin", deAdmin: true, texto: "Qué tal", creadoEn: "2026-11-25T14:01:00Z" },
    { id: 3, autorId: null, autorUsuario: null, autorNombre: null, deAdmin: true, texto: "Chau", creadoEn: "2026-11-25T14:02:00Z" },
  ];
  const paraEmpleado = mensajesParaChat(crudos, "empleado", "e1");
  check(paraEmpleado[0].propio && paraEmpleado[0].autor === null, "empleado: su mensaje va a la derecha y sin nombre");
  check(!paraEmpleado[1].propio && paraEmpleado[1].autor === "Beto Admin", "empleado: el del admin va a la izquierda con nombre");
  check(paraEmpleado[2].autor === TEXTOS.administracion, "empleado: un admin borrado figura como Administración");
  check(paraEmpleado[1].autorClave === "a2" && paraEmpleado[2].autorClave === "admin", "la clave de autor es su id (o el lado si se borró)");
  const paraAdmin = mensajesParaChat(crudos, "admin", "a2");
  check(!paraAdmin[0].propio && paraAdmin[0].autor === "Laura Gómez", "admin: el del empleado va a la izquierda con nombre");
  check(paraAdmin[1].propio && paraAdmin[1].autor === null, "admin: el suyo va a la derecha y sin nombre");
  check(paraAdmin[2].propio && paraAdmin[2].autor === TEXTOS.administracion, "admin: el de otro admin va a la derecha con su nombre");
}

// --- Punto de "sin leer" de los admins: lo último es del empleado y ningún admin lo abrió después ---
check(sinLeerAdmin({ ultimoMensajeDe: "empleado", ultimoMensajeEn: t(10), vistoPorAdminEn: null }), "empleado escribió y ningún admin la abrió: sin leer");
check(sinLeerAdmin({ ultimoMensajeDe: "empleado", ultimoMensajeEn: t(10), vistoPorAdminEn: t(5) }), "un admin la abrió antes del último mensaje: sin leer");
check(!sinLeerAdmin({ ultimoMensajeDe: "empleado", ultimoMensajeEn: t(10), vistoPorAdminEn: t(12) }), "un admin la abrió después del mensaje: leída");
check(!sinLeerAdmin({ ultimoMensajeDe: "admin", ultimoMensajeEn: t(10), vistoPorAdminEn: null }), "si lo último es de un admin, no hay nada sin leer");

check(esperaRespuesta({ ultimoMensajeDe: "empleado", estado: "abierto" }), "abierta y lo último es del empleado: espera");
check(esperaRespuesta({ ultimoMensajeDe: "empleado", estado: "en_curso" }), "en curso y el empleado volvió a escribir: espera");
check(!esperaRespuesta({ ultimoMensajeDe: "admin", estado: "en_curso" }), "ya respondió un admin: no espera");
check(!esperaRespuesta({ ultimoMensajeDe: "empleado", estado: "resuelto" }), "resuelta: no espera");

// --- Validación del texto (como la base) ---
check(validarTexto("", 1) === "texto_vacio", "mensaje: 0 caracteres");
check(validarTexto("   \n\t ", 1) === "texto_vacio", "mensaje: solo espacios y saltos");
check(validarTexto("k", 1) === null, "mensaje: 1 carácter");
check(validarTexto("x".repeat(2000), 1) === null, "mensaje: 2000 caracteres");
check(validarTexto("x".repeat(2001), 1) === "texto_largo", "mensaje: 2001 caracteres");
check(validarTexto("  " + "x".repeat(2000) + "\n ", 1) === null, "los espacios de las puntas no cuentan para el máximo");
check(validarTexto("cuat", 5) === "texto_corto", "abrir: 4 caracteres");
check(validarTexto("  cuat \n", 5) === "texto_corto", "abrir: 4 caracteres con espacios alrededor");
check(validarTexto("cinco", 5) === null, "abrir: 5 caracteres");
check(largo("😀😀") === 2, "un emoji cuenta 1, como en la base");
check(validarTexto("😀".repeat(2000), 1) === null, "2000 emojis entran (la base cuenta caracteres, no bytes)");
check(limpiarTexto("\n  Hola\nchau  \t") === "Hola\nchau", "limpiar saca las puntas pero deja los saltos del medio");

// --- Primera línea para las listas ---
check(primeraLinea("Hola\nsegunda línea") === "Hola", "toma la primera línea");
check(primeraLinea("\n\n  Hola  \nchau") === "Hola", "saltea líneas vacías y recorta espacios");
check(primeraLinea("x".repeat(200), 120) === "x".repeat(119) + "…", "recorta las largas con '…'");
check(primeraLinea("x".repeat(120), 120) === "x".repeat(120), "si entra justo, no recorta");
check(primeraLinea("") === "", "texto vacío: línea vacía");

// --- Varios ---
check(numeroConsulta(123) === "#123", "número de consulta");
check(cantidadMensajes(1) === "1 mensaje", "singular: 1 mensaje");
check(cantidadMensajes(7) === "7 mensajes", "plural: 7 mensajes");
const codigos = Object.keys(ERRORES_CONSULTA);
check(codigoDeError("demasiados_mensajes", codigos) === "demasiados_mensajes", "reconoce el error de la base");
check(codigoDeError('permission denied for function abrir_consulta', codigos) === null, "un error desconocido no se traduce");
for (const c of ["no_autorizado", "consulta_no_encontrada", "texto_corto", "texto_vacio", "texto_largo", "herramienta_invalida", "demasiados_mensajes"]) {
  check(Boolean(ERRORES_CONSULTA[c]), `hay mensaje para el error ${c}`);
}

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
process.exit(fallas ? 1 : 0);
