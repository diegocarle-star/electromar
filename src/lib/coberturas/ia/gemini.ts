import "server-only";
import { crearLectorGemini } from "./gemini-cliente";
import { MODELO_GEMINI_POR_DEFECTO } from "./prompts";
import type { LectorDocumentos } from "./tipos";

// Adaptador server-only para Coberturas especiales (Etapa 3).
// Nunca expone GEMINI_API_KEY ni loguea contenido de recetas/presupuestos.
export function estaIaConfigurada(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getLectorDocumentos(): LectorDocumentos {
  const modeloEnv = process.env.GEMINI_MODEL?.trim();
  return crearLectorGemini({
    apiKey: process.env.GEMINI_API_KEY ?? "",
    modelo: modeloEnv ? modeloEnv : MODELO_GEMINI_POR_DEFECTO,
  });
}
