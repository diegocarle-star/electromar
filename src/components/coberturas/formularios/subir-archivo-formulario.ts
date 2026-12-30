import { TAMANO_MAXIMO, tipoPorFirma, BYTES_FIRMA } from "@/lib/coberturas/adjuntos";
import { BUCKET_FORMULARIOS, rutaArchivoFormulario } from "@/lib/coberturas/formularios/archivos";
import { esSesionVencida } from "@/lib/coberturas/formularios/carga-segura";
import { errorDeFormatoArchivo } from "@/lib/coberturas/formularios/formato-archivo";
import type { ArchivoRpc } from "@/lib/coberturas/formularios/tipos";
import { elegirArchivoPedido, type ArchivoPedidoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import { createClientNavegador } from "@/lib/supabase/navegador";

// Una foto de celular suele pasar los 4 MB: se achica (JPEG) hasta que entre.
// Prueba cada par (lado más largo, calidad) hasta lograrlo.
const INTENTOS_FOTO: readonly (readonly [number, number])[] = [
  [2400, 0.85],
  [1800, 0.78],
  [1400, 0.7],
];

async function achicarFoto(archivo: File): Promise<File | null> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("imagen_ilegible"));
      el.src = url;
    });
    for (const [ladoMax, calidad] of INTENTOS_FOTO) {
      const escala = Math.min(1, ladoMax / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", calidad));
      if (blob && blob.size > 0 && blob.size <= TAMANO_MAXIMO) {
        return new File([blob], `${archivo.name.replace(/\.[^.]+$/, "") || "foto"}.jpg`, { type: "image/jpeg" });
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type ArchivoPreparado = { ok: true; elegido: ArchivoPedidoElegido } | { ok: false; error: string };

// Revisa el archivo por su contenido (no por la extensión) antes de subirlo.
// El formato va antes que el tamaño (un HEIC de 6 MB no sirve aunque se achique).
// Una foto que pesa de más se achica; un PDF que pesa de más, no.
export async function prepararArchivoFormulario(archivo: File): Promise<ArchivoPreparado> {
  let listo = archivo;
  if (archivo.size > 0) {
    const inicio = new Uint8Array(await archivo.slice(0, BYTES_FIRMA).arrayBuffer());
    const errorDeFormato = errorDeFormatoArchivo(inicio);
    if (errorDeFormato) return { ok: false, error: errorDeFormato };
    if (archivo.size > TAMANO_MAXIMO && tipoPorFirma(inicio) !== "application/pdf") listo = (await achicarFoto(archivo)) ?? archivo;
  }
  return elegirArchivoPedido(listo);
}

// ¿La sesión de este navegador sigue valiendo? getUser() le pregunta a Supabase
// (y renueva el token si hace falta). Si no se puede saber (sin red), se sigue:
// el envío mismo avisa si algo falla.
export async function sesionVencidaEnNavegador(): Promise<boolean> {
  const { data, error } = await createClientNavegador().auth.getUser();
  return esSesionVencida({ hayUsuario: Boolean(data.user), error });
}

// Sube con la sesión de quien carga, a su propia carpeta del bucket privado
// (la política de Storage lo exige). Con contentType explícito: la base lo compara.
export async function subirArchivoFormulario(elegido: ArchivoPedidoElegido, perfilId: string): Promise<ArchivoRpc | null> {
  const ruta = rutaArchivoFormulario(perfilId, crypto.randomUUID(), elegido.extension);
  const { error } = await createClientNavegador()
    .storage.from(BUCKET_FORMULARIOS)
    .upload(ruta, elegido.archivo, { contentType: elegido.mime, upsert: false, cacheControl: "0" });
  return error ? null : { ruta, nombre: elegido.nombre, mime: elegido.mime };
}
