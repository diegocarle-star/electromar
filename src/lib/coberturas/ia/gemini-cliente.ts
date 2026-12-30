// Cliente puro sobre Gemini REST API (sin dependencias npm nuevas ni "server-only").
// Admite inyección de fetchFn para pruebas unitarias sin red.
import { BYTES_FIRMA, esMimeAdjunto, TAMANO_MAXIMO, tipoPorFirma } from "../adjuntos";
import {
  extraerJsonDeTexto,
  normalizarCotizacionIa,
  normalizarRecetaIa,
  normalizarSugerenciaSurIa,
} from "./normalizar";
import {
  armarCuerpoGemini,
  armarSolicitudCotizacion,
  armarSolicitudReceta,
  armarSolicitudSugerenciaSur,
  esNombreModeloValido,
  MODELO_GEMINI_POR_DEFECTO,
  type SolicitudGemini,
} from "./prompts";
import {
  MAX_ARCHIVOS_IA,
  type ArchivoParaIa,
  type LectorDocumentos,
  type ResultadoIa,
} from "./tipos";

const MAX_TEXTO_MAIL = 25_000;
const MAX_BASE64_CHARS = Math.ceil(TAMANO_MAXIMO / 3) * 4;
const TIMEOUT_POR_DEFECTO_MS = 25_000;
const PATRON_BASE64_ESTRICTA = /^[A-Za-z0-9+/]+={0,2}$/;

type ConfigClienteGemini = {
  apiKey: string;
  modelo?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
};

function normalizarArchivoParaIa(archivo: unknown): ArchivoParaIa | null {
  if (!archivo || typeof archivo !== "object" || Array.isArray(archivo)) return null;
  const cand = archivo as { mime?: unknown; base64?: unknown };
  if (!esMimeAdjunto(cand.mime) || typeof cand.base64 !== "string") return null;

  const b64 = cand.base64.replace(/\s+/g, "");
  if (b64.length < 4 || b64.length > MAX_BASE64_CHARS || b64.length % 4 !== 0) return null;
  if (!PATRON_BASE64_ESTRICTA.test(b64)) return null;

  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  const bytesTotales = (b64.length * 3) / 4 - padding;
  if (bytesTotales <= 0 || bytesTotales > TAMANO_MAXIMO) return null;

  let binInicio: string;
  try {
    // 24 caracteres base64 equivalen a hasta 18 bytes (> BYTES_FIRMA = 12), siempre múltiplo de 4.
    binInicio = atob(b64.slice(0, 24));
  } catch {
    return null;
  }
  const inicio = new Uint8Array(Math.min(binInicio.length, BYTES_FIRMA));
  for (let i = 0; i < inicio.length; i++) inicio[i] = binInicio.charCodeAt(i);
  if (tipoPorFirma(inicio) !== cand.mime) return null;

  return { mime: cand.mime, base64: b64 };
}

function normalizarListaArchivosParaIa(
  archivo: unknown,
  archivos: unknown,
): { ok: true; lista: ArchivoParaIa[] } | { ok: false } {
  let crudos: unknown[];
  if (archivos !== undefined && archivos !== null) {
    if (!Array.isArray(archivos)) return { ok: false };
    crudos = archivos;
  } else if (archivo !== undefined && archivo !== null) {
    crudos = [archivo];
  } else {
    return { ok: true, lista: [] };
  }

  if (crudos.length > MAX_ARCHIVOS_IA) return { ok: false };
  const lista: ArchivoParaIa[] = [];
  for (const item of crudos) {
    const norm = normalizarArchivoParaIa(item);
    if (!norm) return { ok: false };
    lista.push(norm);
  }
  return { ok: true, lista };
}

function esErrorDeTimeout(err: unknown): boolean {
  if (!err || typeof err !== "object" || !("name" in err)) return false;
  const nombre = (err as { name?: unknown }).name;
  return nombre === "TimeoutError" || nombre === "AbortError";
}

function textoDeRespuestaGemini(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const feedback = (payload as { promptFeedback?: { blockReason?: unknown } }).promptFeedback;
  if (typeof feedback?.blockReason === "string" && feedback.blockReason.trim() !== "") return null;

  const cands = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(cands) || cands.length === 0) return null;
  const primero = cands[0];
  if (!primero || typeof primero !== "object" || Array.isArray(primero)) return null;

  const finishReason = (primero as { finishReason?: unknown }).finishReason;
  if (finishReason !== undefined && finishReason !== null && finishReason !== "STOP") return null;

  const parts = (primero as { content?: { parts?: unknown } }).content?.parts;
  if (!Array.isArray(parts)) return null;
  const textos = parts
    .map((p) => {
      if (!p || typeof p !== "object" || Array.isArray(p)) return "";
      const part = p as { text?: unknown; thought?: unknown };
      if (part.thought === true) return "";
      return typeof part.text === "string" ? part.text : "";
    })
    .filter(Boolean);
  return textos.length > 0 ? textos.join("\n") : null;
}

export function crearLectorGemini(config: ConfigClienteGemini): LectorDocumentos {
  const apiKey = typeof config.apiKey === "string" ? config.apiKey.trim() : "";
  const modelo = (config.modelo ?? MODELO_GEMINI_POR_DEFECTO).trim();
  const timeoutMs =
    typeof config.timeoutMs === "number" && Number.isFinite(config.timeoutMs) && config.timeoutMs > 0
      ? config.timeoutMs
      : TIMEOUT_POR_DEFECTO_MS;
  const fetchFn = config.fetchFn ?? fetch;

  async function consultar(solicitud: SolicitudGemini): Promise<ResultadoIa<unknown>> {
    if (!apiKey || !esNombreModeloValido(modelo)) {
      return { ok: false, codigo: "ia_no_configurada" };
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
    let resp: Response;
    try {
      resp = await fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(armarCuerpoGemini(solicitud)),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      return { ok: false, codigo: esErrorDeTimeout(e) ? "ia_timeout" : "ia_error_proveedor" };
    }

    if (resp.status === 429) return { ok: false, codigo: "ia_limite_cuota" };
    if (!resp.ok) return { ok: false, codigo: "ia_error_proveedor" };

    let jsonResp: unknown;
    try {
      jsonResp = await resp.json();
    } catch (e) {
      return { ok: false, codigo: esErrorDeTimeout(e) ? "ia_timeout" : "ia_respuesta_invalida" };
    }
    const texto = textoDeRespuestaGemini(jsonResp);
    if (!texto) return { ok: false, codigo: "ia_respuesta_invalida" };
    const extraido = extraerJsonDeTexto(texto);
    if (extraido === null) return { ok: false, codigo: "ia_respuesta_invalida" };
    return { ok: true, datos: extraido };
  }

  return {
    async leerCotizacion(entrada) {
      if (!entrada || typeof entrada !== "object") return { ok: false, codigo: "ia_entrada_invalida" };
      const tieneTexto = typeof entrada.textoMail === "string" && entrada.textoMail.trim().length > 0;
      const listaArchivos = normalizarListaArchivosParaIa(entrada.archivo, entrada.archivos);
      if (!listaArchivos.ok) return { ok: false, codigo: "ia_archivo_invalido" };
      if (!tieneTexto && listaArchivos.lista.length === 0) return { ok: false, codigo: "ia_entrada_invalida" };
      if (typeof entrada.textoMail === "string" && entrada.textoMail.length > MAX_TEXTO_MAIL) {
        return { ok: false, codigo: "ia_entrada_invalida" };
      }

      const raw = await consultar(
        armarSolicitudCotizacion({ ...entrada, archivo: null, archivos: listaArchivos.lista }),
      );
      if (!raw.ok) return raw;
      const datos = normalizarCotizacionIa(raw.datos, entrada);
      return datos ? { ok: true, datos } : { ok: false, codigo: "ia_respuesta_invalida" };
    },

    async leerReceta(entrada) {
      if (!entrada || typeof entrada !== "object") return { ok: false, codigo: "ia_entrada_invalida" };
      const listaArchivos = normalizarListaArchivosParaIa(entrada.archivo, entrada.archivos);
      if (!listaArchivos.ok || listaArchivos.lista.length === 0) {
        return { ok: false, codigo: "ia_archivo_invalido" };
      }
      const raw = await consultar(
        armarSolicitudReceta({ ...entrada, archivo: null, archivos: listaArchivos.lista }),
      );
      if (!raw.ok) return raw;
      const datos = normalizarRecetaIa(raw.datos, entrada);
      return datos ? { ok: true, datos } : { ok: false, codigo: "ia_respuesta_invalida" };
    },

    async sugerirSurYNormalizar(entrada) {
      if (!entrada || typeof entrada !== "object") return { ok: false, codigo: "ia_entrada_invalida" };
      if (typeof entrada.droga !== "string" || entrada.droga.trim().length < 2 || entrada.droga.length > 200) {
        return { ok: false, codigo: "ia_entrada_invalida" };
      }
      const raw = await consultar(armarSolicitudSugerenciaSur(entrada));
      if (!raw.ok) return raw;
      const datos = normalizarSugerenciaSurIa(raw.datos, entrada);
      return datos ? { ok: true, datos } : { ok: false, codigo: "ia_respuesta_invalida" };
    },
  };
}
