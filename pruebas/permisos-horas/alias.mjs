// Resuelve el alias "@/" de la aplicación al correr las pruebas con `node` a secas.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC = new URL("../../src/", import.meta.url);

export async function resolve(specifier, context, next) {
  if (!specifier.startsWith("@/")) return next(specifier, context);
  const base = new URL(specifier.slice(2), SRC);
  const candidato = [".ts", ".tsx", "/index.ts"].map((e) => new URL(base.href + e)).find((u) => existsSync(fileURLToPath(u)));
  return next(candidato ? candidato.href : base.href, context);
}
