// Resolutor para correr la suite con `node` a secas (sin tsx): deja importar
// módulos TS sin extensión, como hace Next.js. Solo para las pruebas.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (!(specifier.startsWith("./") || specifier.startsWith("../"))) throw error;
    const parentDir = context.parentURL ? path.dirname(fileURLToPath(context.parentURL)) : process.cwd();
    const base = path.resolve(parentDir, specifier);
    for (const candidato of [`${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, "index.ts")]) {
      if (existsSync(candidato)) return next(pathToFileURL(candidato).href, context);
    }
    throw error;
  }
}
