// Pruebas de la carga del formulario de cronicidad: sesión vencida, cambios sin
// enviar y formato de archivo (HEIC). Funciones puras, sin base ni red. Todo inventado.
import { esSesionVencida, hayCambiosSinEnviar } from "./formularios/carga-segura";
import { errorDeFormatoArchivo } from "./formularios/formato-archivo";
import { TEXTOS_FORMULARIO as T } from "./formularios/ficha-textos";
import { MEDICAMENTO_VACIO } from "./formularios/validar";

let ok = 0;
let fallas = 0;
const check = (condicion: boolean, mensaje: string) => {
  if (condicion) ok++;
  else {
    fallas++;
    console.error(`FALLA: ${mensaje}`);
  }
};

// --- Sesión vencida ---
check(!esSesionVencida({ hayUsuario: true, error: null }), "sesión: con usuario sigue activa");
check(esSesionVencida({ hayUsuario: false, error: null }), "sesión: sin usuario y sin error, venció");
check(esSesionVencida({ hayUsuario: false, error: { name: "AuthSessionMissingError" } }), "sesión: sin sesión guardada, venció");
check(esSesionVencida({ hayUsuario: false, error: { name: "AuthApiError", status: 400 } }), "sesión: refresh token inválido (400), venció");
check(esSesionVencida({ hayUsuario: false, error: { status: 401 } }) && esSesionVencida({ hayUsuario: false, error: { status: 403 } }), "sesión: 401 y 403 vencieron");
check(!esSesionVencida({ hayUsuario: false, error: { name: "AuthRetryableFetchError", status: 0 } }), "sesión: sin red no es sesión vencida");
check(!esSesionVencida({ hayUsuario: false, error: { name: "AuthUnknownError", status: 500 } }), "sesión: error del servidor no es sesión vencida");
check(!esSesionVencida({ hayUsuario: true, error: { status: 401 } }), "sesión: con usuario nunca se da por vencida");

// --- Cambios sin enviar ---
const inicial = [{ ...MEDICAMENTO_VACIO, nombreGenerico: "Droga Inventada", dosisDiaria: "1" }];
check(!hayCambiosSinEnviar([MEDICAMENTO_VACIO], [MEDICAMENTO_VACIO], 0), "cambios: pantalla intacta, sin cambios");
check(!hayCambiosSinEnviar(inicial, inicial, 0), "cambios: lo precargado de un rechazado sin tocar, sin cambios");
check(hayCambiosSinEnviar([{ ...MEDICAMENTO_VACIO, nombreGenerico: "x" }], [MEDICAMENTO_VACIO], 0), "cambios: escribió un campo");
check(hayCambiosSinEnviar([{ ...MEDICAMENTO_VACIO, cambioDosis: true }], [MEDICAMENTO_VACIO], 0), "cambios: marcó el cambio de dosis");
check(hayCambiosSinEnviar([MEDICAMENTO_VACIO], [MEDICAMENTO_VACIO], 1), "cambios: eligió un archivo");
check(hayCambiosSinEnviar([MEDICAMENTO_VACIO, MEDICAMENTO_VACIO], [MEDICAMENTO_VACIO], 0), "cambios: agregó un medicamento");
check(hayCambiosSinEnviar([{ ...inicial[0], dosisDiaria: "2" }], inicial, 0), "cambios: editó lo precargado");

// --- Formato de archivo ---
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const heic = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftyp"), ...ascii("heic")]);
const heif = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftyp"), ...ascii("mif1")]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const pdf = new Uint8Array([...ascii("%PDF-1.7"), 0, 0, 0, 0]);
const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0]);
const mp4 = new Uint8Array([0, 0, 0, 0x18, ...ascii("ftyp"), ...ascii("isom")]);
check(errorDeFormatoArchivo(jpeg) === null && errorDeFormatoArchivo(pdf) === null, "formato: JPG y PDF pasan");
check(errorDeFormatoArchivo(heic) === T.formatoHeic && errorDeFormatoArchivo(heif) === T.formatoHeic, "formato: HEIC y HEIF explican cómo resolverlo");
check(T.formatoHeic.includes("Sacar foto") && T.formatoHeic.includes("JPG"), "formato: el texto de HEIC nombra 'Sacar foto' y JPG");
check(errorDeFormatoArchivo(exe) === T.formatoNoPermitido && errorDeFormatoArchivo(mp4) === T.formatoNoPermitido, "formato: otro tipo, mensaje general (un MP4 no es HEIC)");
check(errorDeFormatoArchivo(new Uint8Array(3)) === T.formatoNoPermitido, "formato: archivo cortísimo no se confunde con HEIC");

console.log(fallas === 0 ? `${ok} pruebas OK, 0 fallas` : `${ok} OK, ${fallas} FALLAS`);
if (fallas) process.exit(1);
