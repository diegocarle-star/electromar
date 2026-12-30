// Archivos de los formularios: bucket propio (nunca el de los pedidos) y ruta
// <quien sube>/<uuid>.<ext>. La firma de bytes, el tamaño y el nombre se
// revisan con validarAdjunto, tipoPorFirma y nombreSeguro de ../adjuntos.
import { esMimeAdjunto, extensionDe, type ExtensionAdjunto } from "../adjuntos";
import type { ArchivoRpc } from "./tipos";

export const BUCKET_FORMULARIOS = "coberturas-formularios" as const;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATRON_RUTA = new RegExp(`^(${UUID})/${UUID}\\.(jpg|png|webp|pdf)$`);

export const rutaArchivoFormulario = (perfilId: string, uuid: string, extension: ExtensionAdjunto) =>
  `${perfilId}/${uuid}.${extension}`;

// Con perfilId, además controla que sea de la carpeta de esa persona.
export function esRutaArchivoFormulario(ruta: unknown, perfilId?: string): ruta is string {
  if (typeof ruta !== "string") return false;
  const m = PATRON_RUTA.exec(ruta);
  return m !== null && (perfilId === undefined || m[1] === perfilId);
}

const CLAVES = ["ruta", "nombre", "mime"] as const;

// Lo que manda el navegador después de subir (la base vuelve a controlar
// todo, incluido el dueño y el tamaño real).
export function esArchivoFormularioSubido(a: unknown, perfilId: string): a is ArchivoRpc {
  if (typeof a !== "object" || a === null || Array.isArray(a)) return false;
  const obj = a as Record<string, unknown>;
  if (Object.keys(obj).length !== CLAVES.length || !CLAVES.every((c) => Object.hasOwn(obj, c))) return false;
  const { ruta, nombre, mime } = obj;
  return (
    esRutaArchivoFormulario(ruta, perfilId) &&
    typeof nombre === "string" &&
    [...nombre].length >= 1 &&
    [...nombre].length <= 200 &&
    esMimeAdjunto(mime) &&
    ruta.endsWith(`.${extensionDe(mime)}`)
  );
}
