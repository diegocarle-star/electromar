// Pruebas de las funciones puras de "Consultas a externos" (sin base ni red).
import { register } from "node:module";

register(new URL("../presencia/resolver.mjs", import.meta.url));

const {
  LARGO_ASUNTO_MAX,
  LARGO_ASUNTO_MIN,
  LARGO_EXPEDIENTE_MAX,
  LARGO_EXPEDIENTE_MIN,
  LARGO_EXTERNO_MAX,
  LARGO_EXTERNO_MIN,
  LARGO_MENSAJE_MAX,
  LARGO_MOTIVO_MAX,
  LARGO_MOTIVO_MIN,
  LARGO_RESUMEN_MAX,
  LARGO_RESUMEN_MIN,
  largo,
  limpiarTexto,
  normalizarNombreExterno,
  validarAsunto,
  validarMensajeExterno,
  validarMotivoReapertura,
  validarNombreExpediente,
  validarNombreExterno,
  validarResumenExpediente,
} = await import("../../src/lib/externos/validaciones");

const {
  codigoErrorExterno,
  contarConsultasConMensajesNuevos,
  mensajesExternoParaChat,
  textoErrorExterno,
  tieneMensajesNuevos,
} = await import("../../src/lib/externos/estado");

const { TEXTOS_EXTERNOS, VERSION_AVISO_EXTERNO } = await import("../../src/lib/externos/textos");

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

// --- Validaciones ---
check(limpiarTexto("  hola \n ") === "hola", "limpiarTexto recorta espacios y saltos de bordes");
check(largo("😀ab") === 3, "largo cuenta codepoints unicode");

check(validarAsunto("  ").error !== undefined, "asunto vacío rechaza");
check(validarAsunto("ab").error !== undefined, `asunto menor a ${LARGO_ASUNTO_MIN} rechaza`);
check(validarAsunto("Línea 1\nLínea 2").error !== undefined, "asunto con salto de línea rechaza");
check(validarAsunto("x".repeat(LARGO_ASUNTO_MAX + 1)).error !== undefined, `asunto mayor a ${LARGO_ASUNTO_MAX} rechaza`);
check(validarAsunto("  Autorización OSFOT  ").valor === "Autorización OSFOT", "asunto válido devuelve valor limpio");

check(validarMensajeExterno("", false).error !== undefined, "mensaje vacío sin adjunto rechaza");
check(validarMensajeExterno("", true).valor === "", "mensaje vacío con adjunto pasa");
check(validarMensajeExterno("x".repeat(LARGO_MENSAJE_MAX + 1), false).error !== undefined, "mensaje muy largo rechaza");
check(validarMensajeExterno("  Hola  ", false).valor === "Hola", "mensaje válido devuelve valor limpio");

check(validarNombreExpediente("ab").error !== undefined, `expediente menor a ${LARGO_EXPEDIENTE_MIN} rechaza`);
check(validarNombreExpediente("EXP\n01").error !== undefined, "expediente multilínea rechaza");
check(validarNombreExpediente("x".repeat(LARGO_EXPEDIENTE_MAX + 1)).error !== undefined, "expediente largo rechaza");
check(validarNombreExpediente(" EXP-2026-01 ").valor === "EXP-2026-01", "expediente válido pasa");

check(validarResumenExpediente("Muy corto").error !== undefined, `resumen menor a ${LARGO_RESUMEN_MIN} rechaza`);
check(validarResumenExpediente("x".repeat(LARGO_RESUMEN_MAX + 1)).error !== undefined, "resumen largo rechaza");
check(validarResumenExpediente("Se verificó la documentación médica y se autorizó.").valor !== undefined, "resumen válido pasa");

check(validarMotivoReapertura("ab").error !== undefined, `motivo menor a ${LARGO_MOTIVO_MIN} rechaza`);
check(validarMotivoReapertura("x".repeat(LARGO_MOTIVO_MAX + 1)).error !== undefined, "motivo largo rechaza");
check(validarMotivoReapertura("Falta adjuntar orden firmada").valor === "Falta adjuntar orden firmada", "motivo válido pasa");

check(validarNombreExterno("O").error !== undefined, `organización menor a ${LARGO_EXTERNO_MIN} rechaza`);
check(validarNombreExterno("Org\n2").error !== undefined, "organización multilínea rechaza");
check(validarNombreExterno("x".repeat(LARGO_EXTERNO_MAX + 1)).error !== undefined, "organización larga rechaza");
check(validarNombreExterno("  OSFOT   Central ").valor === "OSFOT Central", "organización colapsa espacios");
check(normalizarNombreExterno("  Ósfòt ") === "osfot", "normalizar quita tildes y pasa a minúsculas");

// --- Mensajes nuevos / sin leer ---
check(
  tieneMensajesNuevos({
    ultimoMensajeEn: "2026-12-18T12:00:00Z",
    ultimoMensajeDe: "interno",
    vistoEn: null,
    miLado: "externo",
  }),
  "sin leer para externo si último es interno y nunca vio",
);
check(
  !tieneMensajesNuevos({
    ultimoMensajeEn: "2026-12-18T12:00:00Z",
    ultimoMensajeDe: "externo",
    vistoEn: null,
    miLado: "externo",
  }),
  "no marca nuevo al externo si último fue de su propio lado",
);
check(
  tieneMensajesNuevos({
    ultimoMensajeEn: "2026-12-18T12:05:00Z",
    ultimoMensajeDe: "externo",
    vistoEn: "2026-12-18T12:00:00Z",
    miLado: "interno",
  }),
  "sin leer para interno si último externo es posterior a visto_en",
);
check(
  !tieneMensajesNuevos({
    ultimoMensajeEn: "2026-12-18T12:00:00Z",
    ultimoMensajeDe: "externo",
    vistoEn: "2026-12-18T12:00:00Z",
    miLado: "interno",
  }),
  "leído si visto_en es igual al último mensaje",
);

const conteo = contarConsultasConMensajesNuevos(
  [
    { ultimo_mensaje_en: "2026-12-18T12:05:00Z", ultimo_mensaje_de: "externo", visto_en: null },
    { ultimo_mensaje_en: "2026-12-18T12:05:00Z", ultimo_mensaje_de: "externo", visto_en: "2026-12-18T12:06:00Z" },
    { ultimo_mensaje_en: "2026-12-18T12:05:00Z", ultimo_mensaje_de: "interno", visto_en: null },
  ],
  "interno",
);
check(conteo === 1, "contarConsultasConMensajesNuevos cuenta solo las pendientes de su lado");

// --- Mensajes para PanelChat ---
const msgsBase = [
  { id: 1, lado: "externo" as const, autor_id: "u-ext-1", autor_nombre: "Laura OSFOT", texto: "Hola", creado_en: "2026-12-18T10:00:00Z" },
  { id: 2, lado: "interno" as const, autor_id: null, autor_nombre: "Pensando Salud", texto: "Buen día", creado_en: "2026-12-18T10:01:00Z" },
];
const chatExt = mensajesExternoParaChat(msgsBase, "externo", "u-ext-2");
check(chatExt[0].propio === false && chatExt[0].autor === "Laura OSFOT", "vista externo: otro usuario de su org aparece como propio? no, va con su nombre (otro usuario = false o izquierdo? solo mis propios mensajes van a la derecha)");
check(chatExt[1].propio === false && chatExt[1].autor === "Pensando Salud" && chatExt[1].autorClave === "interno", "vista externo: lado interno siempre muestra Pensando Salud");

const chatExtMio = mensajesExternoParaChat(msgsBase, "externo", "u-ext-1");
check(chatExtMio[0].propio === true && chatExtMio[0].autor === null, "vista externo: mensaje propio va a la derecha sin nombre arriba");

const chatInt = mensajesExternoParaChat(
  [
    { id: 1, lado: "externo", autor_id: "u-ext-1", autor_nombre: "Laura OSFOT", texto: "Hola", creado_en: "2026-12-18T10:00:00Z" },
    { id: 2, lado: "interno", autor_id: "u-int-2", autor_nombre: "Sofía PS", texto: "Ya reviso", creado_en: "2026-12-18T10:01:00Z" },
    { id: 3, lado: "interno", autor_id: "u-int-1", autor_nombre: "Yo PS", texto: "Listo", creado_en: "2026-12-18T10:02:00Z" },
  ],
  "interno",
  "u-int-1",
);
check(chatInt[0].propio === false && chatInt[0].autor === "Laura OSFOT", "vista interno: externo va a la izquierda con nombre");
check(chatInt[1].propio === true && chatInt[1].autor === "Sofía PS", "vista interno: otro interno va a la derecha mostrando su nombre");
check(chatInt[2].propio === true && chatInt[2].autor === null, "vista interno: mensaje propio va a la derecha sin repetir nombre");

// --- Errores y textos ---
check(codigoErrorExterno("error: consulta_finalizada") === "consulta_finalizada", "detecta código conocido");
check(codigoErrorExterno("error desconocido con Juan Perez") === "desconocido", "oculta mensajes desconocidos");
check(!textoErrorExterno("algo con datos privados").includes("privados"), "error desconocido nunca devuelve texto crudo");
check(VERSION_AVISO_EXTERNO === "v1" && TEXTOS_EXTERNOS.avisoDatosSalud.length > 15, "textos y versión presentes");

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
