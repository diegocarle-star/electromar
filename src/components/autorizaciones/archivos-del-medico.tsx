import { esImagen, tamanoLegible } from "@/lib/coberturas/adjuntos";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import type { DetalleFormulario } from "@/lib/coberturas/formularios/tipos";

const rutaArchivo = (id: string) => `/coberturas/formularios/archivos/${id}`;

// Las imágenes se ven en la página; el PDF se abre en otra pestaña (la CSP del
// portal no deja embeberlo). Siempre por la ruta con sesión, nunca por Storage.
export function ArchivosDelMedico({ archivos }: { archivos: DetalleFormulario["archivos"] }) {
  return (
    <section aria-labelledby="aut-archivos" className="panel space-y-4">
      <h3 id="aut-archivos" className="subtitulo">
        {T.seccionArchivos}
      </h3>
      {archivos.map((a) => (
        <div key={a.id} className="space-y-2">
          <p className="flex flex-wrap items-center gap-x-3 text-sm">
            <span className="[overflow-wrap:anywhere]">
              {a.nombre} <span className="text-gris">({tamanoLegible(a.bytes)})</span>
            </span>
            <a
              href={rutaArchivo(a.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
              aria-label={`${T.abrirEnOtraPestana}: ${a.nombre}`}
            >
              {T.abrirEnOtraPestana}
            </a>
          </p>
          {esImagen(a.mime) && (
            // eslint-disable-next-line @next/next/no-img-element -- el archivo es privado y se pide con la sesión: no pasa por el optimizador
            <img src={rutaArchivo(a.id)} alt={a.nombre} loading="lazy" className="max-h-[70vh] max-w-full rounded-chico border border-linea object-contain" />
          )}
        </div>
      ))}
    </section>
  );
}
