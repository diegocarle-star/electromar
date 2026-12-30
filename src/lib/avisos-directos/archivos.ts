// Archivos de Avisos directos: bucket privado propio y ruta
// <quien sube>/<uuid>.<ext>. La base vuelve a controlar todo (dueño, tamaño
// real, que no estén usados). Sin "server-only".
import { esMimeAdjunto, extensionDe, type ExtensionAdjunto } from "../chat/adjuntos";
import { ERRORES_AVISOS_DIRECTOS as E } from "./textos";
import type { ArchivoRpc } from "./tipos";

export const BUCKET_AVISOS_DIRECTOS = "avisos-directos" as const;
export const MAX_ARCHIVOS_AVISO = 5;
export const MAX_ARCHIVOS_RESPUESTA = 1;
const LARGO_NOMBRE_MAX = 200;

export const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATRON_RUTA = new RegExp(`^(${UUID})/${UUID}\\.(jpg|png|webp|pdf)$`);

export const rutaArchivoAviso = (quienSube: string, uuid: string, extension: ExtensionAdjunto) =>
  `${quienSube}/${uuid}.${extension}`;

// Con `quienSube`, además controla que sea de la carpeta de esa persona.
export function esRutaArchivoAviso(ruta: unknown, quienSube?: string): ruta is string {
  if (typeof ruta !== "string") return false;
  const m = PATRON_RUTA.exec(ruta);
  return m !== null && (quienSube === undefined || m[1] === quienSube);
}

const CLAVES = ["ruta", "nombre", "mime"];

function esArchivoSubido(a: unknown, quienSube: string): a is ArchivoRpc {
  if (typeof a !== "object" || a === null || Array.isArray(a)) return false;
  const obj = a as Record<string, unknown>;
  const claves = Object.keys(obj);
  if (claves.length !== CLAVES.length || !CLAVES.every((c) => claves.includes(c))) return false;
  const { ruta, nombre, mime } = obj;
  return (
    esRutaArchivoAviso(ruta, quienSube) &&
    typeof nombre === "string" &&
    [...nombre].length >= 1 &&
    [...nombre].length <= LARGO_NOMBRE_MAX &&
    esMimeAdjunto(mime) &&
    ruta.endsWith(`.${extensionDe(mime)}`)
  );
}

// Lo que manda el navegador después de subir: [{ruta, nombre, mime}].
export function validarArchivos(
  entrada: unknown,
  quienSube: string,
  maximo: number,
): { ok: true; archivos: ArchivoRpc[] } | { ok: false; error: string } {
  if (!Array.isArray(entrada)) return { ok: false, error: E.archivos_invalidos };
  if (entrada.length > maximo) return { ok: false, error: E.demasiados_archivos };
  if (!entrada.every((a) => esArchivoSubido(a, quienSube))) return { ok: false, error: E.archivos_invalidos };
  const archivos = entrada.map((a: ArchivoRpc) => ({ ruta: a.ruta, nombre: a.nombre, mime: a.mime }));
  if (new Set(archivos.map((a) => a.ruta)).size !== archivos.length) return { ok: false, error: E.archivos_invalidos };
  return { ok: true, archivos };
}
