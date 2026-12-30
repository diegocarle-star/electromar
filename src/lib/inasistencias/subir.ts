// Parte del navegador: sube los certificados con la sesión de quien carga, a
// su propia carpeta del bucket privado (la política de Storage lo exige).
// Para revisar y achicar el archivo antes se usa prepararArchivoFormulario.
import type { ArchivoPedidoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import { createClientNavegador } from "@/lib/supabase/navegador";
import { BUCKET_CERTIFICADOS, rutaCertificado } from "./archivos";
import type { ArchivoRpc } from "./tipos";

export { prepararArchivoFormulario as prepararCertificado, sesionVencidaEnNavegador } from "@/components/coberturas/formularios/subir-archivo-formulario";

// Con contentType explícito: la base lo compara con el del archivo subido.
// Devuelve lo que se manda a la acción, o null si no se pudo subir.
export async function subirCertificado(elegido: ArchivoPedidoElegido, quienSubeId: string): Promise<ArchivoRpc | null> {
  const ruta = rutaCertificado(quienSubeId, crypto.randomUUID(), elegido.extension);
  const { error } = await createClientNavegador()
    .storage.from(BUCKET_CERTIFICADOS)
    .upload(ruta, elegido.archivo, { contentType: elegido.mime, upsert: false, cacheControl: "0" });
  return error ? null : { ruta, nombre: elegido.nombre, mime: elegido.mime };
}
