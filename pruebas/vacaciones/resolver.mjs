// Resolutor de las pruebas de Vacaciones: deja importar el código real con `node`
// a secas. Traduce "@/..." y los import sin extensión, y reemplaza por dobles
// solo lo que sale del proyecto (Next, React, Supabase y web-push). Los permisos
// de src/lib/auth.ts y el envío de push corren de verdad contra esos dobles.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src");

const DOBLES = {
  "server-only": "export {};",
  react: "export const cache = (f) => f;",
  "next/navigation": "export function redirect(destino) { throw new Error('REDIRECT ' + destino); }",
  "next/cache": "export function revalidatePath(r) { globalThis.__doble.rutas.push(r); } export function refresh() {}",
  "next/server": "export function after(f) { globalThis.__doble.despues.push(f); }",
  "web-push": "export async function sendNotification(sub, payload) { globalThis.__doble.enviados.push({ sub, payload }); }",
  "@/lib/supabase/server": "export async function createClient() { return globalThis.__doble.cliente; }",
};

function archivo(base) {
  for (const candidato of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (existsSync(candidato)) return pathToFileURL(candidato).href;
  }
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier in DOBLES) {
    return { url: `data:text/javascript,${encodeURIComponent(DOBLES[specifier])}`, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const url = archivo(path.join(SRC, specifier.slice(2)));
    if (url) return next(url, context);
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    if (!(specifier.startsWith("./") || specifier.startsWith("../"))) throw error;
    const url = archivo(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    if (url) return next(url, context);
    throw error;
  }
}
