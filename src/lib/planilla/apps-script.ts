import "server-only";
import type { Celda } from "./parsear";

// Lectura de la planilla a través de un script de Google Apps Script publicado
// como "aplicación web" (el código está en apps-script/Lector.gs).
//
// El portal le manda una clave secreta; el script devuelve las solapas
// Prestadores y Droguerias. Esto corre solo en el servidor: ni la URL ni la
// clave llegan nunca al navegador.
//
// Variables de entorno (en Vercel, tipo "Sensitive"; nunca en el código):
//   PLANILLA_SCRIPT_URL     URL de la aplicación web (termina en /exec)
//   PLANILLA_SCRIPT_CLAVE   la clave que generó crearClave() en el script

export type ConfigScript = { url: string; clave: string };

const URL_VALIDA = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

/** Devuelve la configuración, o null si falta (el portal usa datos de ejemplo). */
export function configScript(env: Record<string, string | undefined> = process.env): ConfigScript | null {
  const url = env.PLANILLA_SCRIPT_URL?.trim();
  const clave = env.PLANILLA_SCRIPT_CLAVE?.trim();
  if (!url || !clave) return null;
  // La clave solo se manda a Google: una URL equivocada no la recibe.
  if (!URL_VALIDA.test(url)) {
    throw new Error("PLANILLA_SCRIPT_URL no es la URL de una aplicación web de Apps Script (tiene que terminar en /exec).");
  }
  return { url, clave };
}

const ERRORES: Record<string, string> = {
  no_autorizado: "El script de la planilla rechazó la clave. ¿Coincide PLANILLA_SCRIPT_CLAVE con la del script?",
  falta_id_planilla: "Al script de la planilla le falta la propiedad ID_PLANILLA.",
  no_se_pudo_leer: "El script no pudo abrir la planilla. ¿La cuenta dueña del script sigue teniendo acceso?",
};

/** Convierte la respuesta del script en filas de celdas. Exportado para probarlo. */
export function solapasDesdeRespuesta(j: unknown): Record<string, Celda[][]> {
  const r = j as { ok?: unknown; error?: unknown; solapas?: unknown };
  if (!r || typeof r !== "object") throw new Error("El script de la planilla devolvió algo inesperado.");
  if (r.ok !== true) {
    throw new Error(ERRORES[String(r.error)] ?? "El script de la planilla devolvió un error.");
  }
  if (!r.solapas || typeof r.solapas !== "object") throw new Error("El script de la planilla no devolvió solapas.");

  const out: Record<string, Celda[][]> = {};
  for (const [nombre, filas] of Object.entries(r.solapas as Record<string, unknown>)) {
    if (!Array.isArray(filas)) continue;
    out[nombre] = filas.map((fila) =>
      (Array.isArray(fila) ? fila : []).map((c): Celda => {
        // Cada celda llega como "texto" o como ["texto", "enlace"].
        if (Array.isArray(c)) {
          const link = typeof c[1] === "string" && /^https?:\/\//i.test(c[1]) ? c[1] : null;
          return { texto: String(c[0] ?? ""), link };
        }
        return { texto: c == null ? "" : String(c), link: null };
      }),
    );
  }
  return out;
}

/** Pide las solapas al script (texto visible + hipervínculos de cada celda). */
export async function leerSolapas(cfg: ConfigScript): Promise<Record<string, Celda[][]>> {
  let r: Response;
  try {
    r = await fetch(cfg.url, {
      method: "POST",
      // text/plain evita complicaciones; el script lee el cuerpo como JSON igual.
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ clave: cfg.clave }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new Error("No se pudo conectar con el script de la planilla (sin respuesta de Google).");
  }
  if (!r.ok) throw new Error(`El script de la planilla respondió con error (HTTP ${r.status}).`);

  const texto = await r.text();
  let j: unknown;
  try {
    j = JSON.parse(texto);
  } catch {
    // Si la aplicación web no está publicada para "Cualquier usuario", Google
    // devuelve una página de inicio de sesión en vez de datos.
    throw new Error('El script de la planilla no devolvió datos. ¿Está implementado con acceso "Cualquier usuario"?');
  }
  return solapasDesdeRespuesta(j);
}
