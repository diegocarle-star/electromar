// Adjuntos de los chats (pedido de Baltazar, F4): funciones puras, probadas en
// pruebas/chat. Sin "server-only": las usan el navegador (antes de subir) y el
// servidor (antes de entregar un archivo).
//
// Solo fotos (JPG, PNG, WebP) y PDF de hasta 4 MB. El tipo se decide por los
// primeros bytes del archivo (su "firma"), no por el nombre: un .exe o un SVG
// renombrado como .png no pasa.

export const TAMANO_MAXIMO = 4 * 1024 * 1024; // igual que el bucket "chats"
export const LARGO_NOMBRE = 120;

export type MimeAdjunto = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
export type ExtensionAdjunto = "jpg" | "png" | "webp" | "pdf";

const EXTENSION: Record<MimeAdjunto, ExtensionAdjunto> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const extensionDe = (mime: MimeAdjunto): ExtensionAdjunto => EXTENSION[mime];
export const esMimeAdjunto = (m: unknown): m is MimeAdjunto => typeof m === "string" && m in EXTENSION;
export const esImagen = (mime: string) => mime.startsWith("image/");

// Bytes que hacen falta leer para reconocer el tipo.
export const BYTES_FIRMA = 12;

const empiezaCon = (b: Uint8Array, firma: number[], desde = 0) => firma.every((x, i) => b[desde + i] === x);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// El tipo real según la firma, o null si no es uno de los permitidos.
export function tipoPorFirma(inicio: Uint8Array): MimeAdjunto | null {
  if (empiezaCon(inicio, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (empiezaCon(inicio, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (empiezaCon(inicio, ascii("RIFF")) && empiezaCon(inicio, ascii("WEBP"), 8)) return "image/webp";
  if (empiezaCon(inicio, ascii("%PDF-"))) return "application/pdf";
  return null;
}

export type ResultadoAdjunto = { ok: true; mime: MimeAdjunto; extension: ExtensionAdjunto } | { ok: false; error: string };

// Revisa un archivo ANTES de subirlo. `mimeDeclarado` es el que dice el
// navegador (File.type): si dice otra cosa que la firma, no pasa.
export function validarAdjunto(tamano: number, inicio: Uint8Array, mimeDeclarado: string): ResultadoAdjunto {
  if (tamano <= 0) return { ok: false, error: "El archivo está vacío." };
  if (tamano > TAMANO_MAXIMO) return { ok: false, error: "Pesa más de 4 MB." };
  const mime = tipoPorFirma(inicio);
  if (!mime) return { ok: false, error: "Solo se pueden adjuntar fotos (JPG, PNG o WebP) o PDF." };
  if (mimeDeclarado && mimeDeclarado !== mime) {
    return { ok: false, error: "El archivo dice ser de un tipo pero por dentro es otro." };
  }
  return { ok: true, mime, extension: extensionDe(mime) };
}

// Nombre para mostrar: sin caminos ("../"), barras ni caracteres de control,
// hasta 120 letras. La base vuelve a limpiarlo.
export function nombreSeguro(nombre: string, extension: ExtensionAdjunto): string {
  const base = nombre.split(/[/\\]/).pop() ?? "";
  const limpio = [...base.replace(/[\u0000-\u001f\u007f]/g, "").trim()].slice(0, LARGO_NOMBRE).join("");
  return limpio === "" || limpio === "." || limpio === ".." ? `archivo.${extension}` : limpio;
}

// Ruta en el bucket "chats" (la misma forma que exige la base).
export function rutaAdjunto(
  tipo: "tarea" | "consulta" | "hora_extra" | "externa",
  chatId: number,
  uuid: string,
  extension: ExtensionAdjunto,
): string {
  return `${tipo}/${chatId}/${uuid}.${extension}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const esIdAdjunto = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

const RUTA = /^(consulta|tarea|hora_extra|externa)\/[0-9]{1,18}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

// Lo que manda el navegador al enviar un mensaje con adjunto: que tenga la
// forma esperada (la base vuelve a controlar todo, incluido que sea de ESE
// chat y que lo haya subido quien escribe).
export function esAdjuntoSubido(a: unknown): a is { ruta: string; nombre: string; mime: MimeAdjunto } {
  if (typeof a !== "object" || a === null) return false;
  const { ruta, nombre, mime } = a as Record<string, unknown>;
  return (
    typeof ruta === "string" &&
    RUTA.test(ruta) &&
    typeof nombre === "string" &&
    [...nombre].length <= 200 &&
    esMimeAdjunto(mime) &&
    ruta.endsWith(`.${extensionDe(mime)}`)
  );
}

// Para el encabezado Content-Disposition: solo letras seguras (el nombre
// completo con tildes va aparte, codificado).
export function nombreDescargaSeguro(nombre: string): string {
  const ascii = nombre.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\;]/g, "").trim();
  return ascii || "archivo";
}

export function tamanoLegible(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
