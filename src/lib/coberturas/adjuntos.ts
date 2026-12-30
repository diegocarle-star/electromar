// Adjuntos privados de pedidos de Coberturas especiales (Etapa 3, Tarea 3.1).
// Sin "server-only": reutiliza la validación pura de firma de bytes de chats y
// agrega rutas, tipos, validaciones y textos propios de cob_adjuntos.
import {
  BYTES_FIRMA,
  esIdAdjunto,
  esImagen,
  esMimeAdjunto,
  extensionDe,
  nombreDescargaSeguro,
  nombreSeguro,
  TAMANO_MAXIMO,
  tamanoLegible,
  tipoPorFirma,
  validarAdjunto,
  type ExtensionAdjunto,
  type MimeAdjunto,
  type ResultadoAdjunto,
} from "../chat/adjuntos";
import { codigoDeErrorPedido, ERRORES_PEDIDOS } from "./pedidos-textos";
import { ERROR_GENERICO, ERRORES_COBERTURAS } from "./textos";

export {
  BYTES_FIRMA,
  esIdAdjunto,
  esImagen,
  esMimeAdjunto,
  extensionDe,
  nombreDescargaSeguro,
  nombreSeguro,
  TAMANO_MAXIMO,
  tamanoLegible,
  tipoPorFirma,
  validarAdjunto,
  type ExtensionAdjunto,
  type MimeAdjunto,
  type ResultadoAdjunto,
};

export const BUCKET_COBERTURAS = "coberturas" as const;
export const MAX_ADJUNTOS_POR_PEDIDO = 20;

export const TIPOS_ADJUNTO_COB = ["receta", "cotizacion", "otro"] as const;
export type TipoAdjuntoCob = (typeof TIPOS_ADJUNTO_COB)[number];

export const NOMBRE_TIPO_ADJUNTO_COB: Record<TipoAdjuntoCob, string> = {
  receta: "Receta",
  cotizacion: "Cotización",
  otro: "Otro comprobante",
};

const PATRON_RUTA_PEDIDO =
  /^pedido\/([1-9][0-9]{0,17})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

export function rutaAdjuntoPedido(pedidoId: number, uuid: string, extension: ExtensionAdjunto): string {
  return `pedido/${pedidoId}/${uuid}.${extension}`;
}

export function esRutaAdjuntoPedido(ruta: unknown, pedidoId?: number): ruta is string {
  if (typeof ruta !== "string") return false;
  const m = PATRON_RUTA_PEDIDO.exec(ruta);
  if (!m) return false;
  if (pedidoId !== undefined && m[1] !== String(pedidoId)) return false;
  return true;
}

const CLAVES_SUBIDO = ["tipo", "ruta", "nombre", "mime", "cotizacionId"] as const;

export type AdjuntoPedidoSubido = {
  tipo: TipoAdjuntoCob;
  ruta: string;
  nombre: string;
  mime: MimeAdjunto;
  cotizacionId: number | null;
};

export function esAdjuntoPedidoSubido(a: unknown): a is AdjuntoPedidoSubido {
  if (typeof a !== "object" || a === null || Array.isArray(a)) return false;
  const obj = a as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== CLAVES_SUBIDO.length || !CLAVES_SUBIDO.every((c) => Object.hasOwn(obj, c))) return false;

  const { tipo, ruta, nombre, mime, cotizacionId } = obj;
  if (typeof tipo !== "string" || !(TIPOS_ADJUNTO_COB as readonly string[]).includes(tipo)) return false;
  if (!esRutaAdjuntoPedido(ruta)) return false;
  if (typeof nombre !== "string" || [...nombre].length < 1 || [...nombre].length > 200) return false;
  if (!esMimeAdjunto(mime) || !ruta.endsWith(`.${extensionDe(mime)}`)) return false;

  if (cotizacionId !== null) {
    if (tipo !== "cotizacion") return false;
    if (typeof cotizacionId !== "number" || !Number.isSafeInteger(cotizacionId) || cotizacionId <= 0) {
      return false;
    }
  }
  return true;
}

// Códigos propios de cob_registrar_adjunto (sin colisiones con ERRORES_COBERTURAS ni ERRORES_PEDIDOS).
export const ERRORES_ADJUNTOS_COB: Record<string, string> = {
  tipo_archivo_invalido: "Elegí si el archivo es una receta, una cotización u otro comprobante.",
  limite_adjuntos: "Este pedido ya alcanzó el máximo de 20 adjuntos.",
  adjunto_invalido: "Ese archivo no cumple el formato permitido (JPG, PNG, WebP o PDF).",
  adjunto_no_encontrado: "No encontramos ese archivo subido. Volvé a adjuntarlo.",
  adjunto_usado: "Ese archivo ya quedó registrado en otro adjunto.",
  adjunto_grande: "El archivo pesa más de 4 MB.",
};

export function codigoErrorAdjuntoCob(mensaje: string): string | null {
  return (
    Object.keys(ERRORES_ADJUNTOS_COB).find((c) => mensaje.includes(c)) ??
    codigoDeErrorPedido(mensaje)
  );
}

export function mensajeErrorAdjuntoCob(mensaje: string): string {
  const codigo = codigoErrorAdjuntoCob(mensaje);
  if (!codigo) return ERROR_GENERICO;
  return (
    ERRORES_ADJUNTOS_COB[codigo] ??
    ERRORES_PEDIDOS[codigo] ??
    ERRORES_COBERTURAS[codigo] ??
    ERROR_GENERICO
  );
}
