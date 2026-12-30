import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { ArchivoAviso } from "@/lib/avisos-directos/tipos";
import { tamanoLegible } from "@/lib/coberturas/adjuntos";

// Archivos de un aviso o de una respuesta. La ruta los entrega con la sesión.
export function ArchivosAviso({ archivos }: { archivos: readonly ArchivoAviso[] }) {
  if (archivos.length === 0) return null;
  return (
    <ul className="divide-y divide-linea-suave text-sm">
      {archivos.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="[overflow-wrap:anywhere]">
            {a.nombre} <span className="text-gris">({tamanoLegible(a.bytes)})</span>
          </span>
          <span className="flex gap-2">
            <a href={`/avisos-directos/archivos/${a.id}`} target="_blank" rel="noopener noreferrer" className="boton-sec chico min-h-11" aria-label={T.abrirNueva(a.nombre)}>
              {T.abrir}
            </a>
            <a href={`/avisos-directos/archivos/${a.id}?descargar=1`} className="boton-sec chico min-h-11" aria-label={T.descargarArchivo(a.nombre)}>
              {T.descargar}
            </a>
          </span>
        </li>
      ))}
    </ul>
  );
}
