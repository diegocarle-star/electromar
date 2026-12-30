import {
  BUCKET_COBERTURAS,
  BYTES_FIRMA,
  nombreSeguro,
  rutaAdjuntoPedido,
  validarAdjunto,
  type ExtensionAdjunto,
  type MimeAdjunto,
} from "@/lib/coberturas/adjuntos";
import { createClientNavegador } from "@/lib/supabase/navegador";

export type ArchivoPedidoElegido = {
  archivo: File;
  nombre: string;
  mime: MimeAdjunto;
  extension: ExtensionAdjunto;
};

// Tope conservador para el envío multipart a Server Actions en Vercel (límite 4,5 MB).
const MAX_TOTAL_IA_BYTES = 3_800_000;
const MAX_LADO_IMAGEN_IA = 1600;
const UMBRAL_COMPRIMIR_IMAGEN = 900_000;

export function claveArchivoElegido(archivo: File): string {
  return `${archivo.name}:${archivo.size}:${archivo.lastModified}`;
}

// Revisa los primeros bytes del archivo antes de subirlo al bucket privado "coberturas".
export async function elegirArchivoPedido(
  archivo: File,
): Promise<{ ok: true; elegido: ArchivoPedidoElegido } | { ok: false; error: string }> {
  const inicio = new Uint8Array(await archivo.slice(0, BYTES_FIRMA).arrayBuffer());
  const v = validarAdjunto(archivo.size, inicio, archivo.type);
  if (!v.ok) return v;
  return {
    ok: true,
    elegido: {
      archivo,
      nombre: nombreSeguro(archivo.name, v.extension),
      mime: v.mime,
      extension: v.extension,
    },
  };
}

// Valida múltiples archivos de una sola selección respetando un cupo máximo.
export async function elegirArchivosPedido(
  entrada: FileList | readonly File[],
  cupoMaximo: number,
  existentes: readonly ArchivoPedidoElegido[] = [],
): Promise<{ validos: ArchivoPedidoElegido[]; errores: string[]; omitidosPorCupo: number }> {
  const lista = Array.from(entrada);
  const clavesVistas = new Set(existentes.map((e) => claveArchivoElegido(e.archivo)));
  const validos: ArchivoPedidoElegido[] = [];
  const errores: string[] = [];
  let omitidosPorCupo = 0;

  for (const f of lista) {
    const clave = claveArchivoElegido(f);
    if (clavesVistas.has(clave)) continue;
    if (existentes.length + validos.length >= cupoMaximo) {
      omitidosPorCupo += 1;
      continue;
    }
    const r = await elegirArchivoPedido(f);
    if (!r.ok) {
      errores.push(`${f.name || "Archivo"}: ${r.error}`);
      continue;
    }
    clavesVistas.add(clave);
    validos.push(r.elegido);
  }

  return { validos, errores, omitidosPorCupo };
}

async function comprimirImagenParaIa(elegido: ArchivoPedidoElegido): Promise<File> {
  if (elegido.mime === "application/pdf" || typeof document === "undefined") {
    return elegido.archivo;
  }
  const url = URL.createObjectURL(elegido.archivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("imagen_ilegible"));
      el.src = url;
    });
    const maxDim = Math.max(img.naturalWidth, img.naturalHeight);
    const escala = maxDim > MAX_LADO_IMAGEN_IA ? MAX_LADO_IMAGEN_IA / maxDim : 1;
    const ancho = Math.max(1, Math.round(img.naturalWidth * escala));
    const alto = Math.max(1, Math.round(img.naturalHeight * escala));

    const canvas = document.createElement("canvas");
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext("2d");
    if (!ctx) return elegido.archivo;
    ctx.drawImage(img, 0, 0, ancho, alto);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob || blob.size <= 0 || blob.size >= elegido.archivo.size) {
      return elegido.archivo;
    }
    const baseNombre = elegido.nombre.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseNombre}.jpg`, { type: "image/jpeg" });
  } catch {
    return elegido.archivo;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Prepara una copia liviana para lectura IA (los adjuntos guardados en Storage siguen siendo los originales).
export async function prepararArchivosParaIa(
  elegidos: readonly ArchivoPedidoElegido[],
): Promise<{ ok: true; archivos: File[] } | { ok: false; error: string }> {
  const varios = elegidos.length > 1;
  const archivos: File[] = [];
  let totalBytes = 0;

  for (const e of elegidos) {
    const debeComprimir =
      e.mime !== "application/pdf" && (varios || e.archivo.size > UMBRAL_COMPRIMIR_IMAGEN);
    const listo = debeComprimir ? await comprimirImagenParaIa(e) : e.archivo;
    totalBytes += listo.size;
    archivos.push(listo);
  }

  if (totalBytes > MAX_TOTAL_IA_BYTES) {
    return {
      ok: false,
      error:
        "Los archivos juntos superan el tamaño máximo para una lectura con IA (~3,8 MB). Probá con menos archivos a la vez o subilos primero como adjuntos del pedido.",
    };
  }

  return { ok: true, archivos };
}

// Sube al bucket privado con la sesión del operador (upsert: false para no pisar).
export async function subirAdjuntoPedido(
  elegido: ArchivoPedidoElegido,
  pedidoId: number,
): Promise<{ ruta: string; nombre: string; mime: MimeAdjunto } | null> {
  const ruta = rutaAdjuntoPedido(pedidoId, crypto.randomUUID(), elegido.extension);
  const { error } = await createClientNavegador()
    .storage.from(BUCKET_COBERTURAS)
    .upload(ruta, elegido.archivo, {
      contentType: elegido.mime,
      upsert: false,
      cacheControl: "0",
    });
  if (error) return null;
  return { ruta, nombre: elegido.nombre, mime: elegido.mime };
}
