// Gancho de carga para probar el código de servidor con `node` a secas: cambia
// Next, Supabase, la sesión y web-push por dobles que leen globalThis.__dobles,
// y resuelve los imports "@/..." contra src/. Solo para las pruebas.
import { existsSync } from "node:fs";

const DOBLES = {
  "server-only": "export {};",
  "next/server": "export const after = (fn) => globalThis.__dobles.despues.push(fn);",
  "next/cache":
    "export const revalidatePath = (ruta) => globalThis.__dobles.rutas.push(ruta); export const refresh = () => { globalThis.__dobles.refrescos++; };",
  "@/lib/auth":
    "export const getUsuarioActual = async () => { if (globalThis.__dobles.sinSesion) throw new Error('redirect:/login'); return globalThis.__dobles.usuario; }; export const exigirUsuarioHabilitado = async () => { globalThis.__dobles.exigidos++; return globalThis.__dobles.usuario; };",
  "@/lib/supabase/server": "export const createClient = async () => globalThis.__dobles.supabase;",
  "web-push": "export const sendNotification = (...args) => globalThis.__dobles.enviar(...args);",
};

const SRC = new URL("../../src/", import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier in DOBLES) {
    return { url: `data:text/javascript,${encodeURIComponent(DOBLES[specifier])}`, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const base = new URL(specifier.slice(2), SRC).href;
    for (const candidato of [`${base}.ts`, `${base}/index.ts`]) {
      if (existsSync(new URL(candidato))) return { url: candidato, shortCircuit: true };
    }
  }
  return next(specifier, context);
}
