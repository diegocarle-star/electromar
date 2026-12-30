import { TEXTOS_FORMULARIO } from "@/lib/coberturas/formularios/ficha-textos";
import type { ArchivoGuardado } from "@/lib/coberturas/formularios/ficha";
import { tamanoLegible } from "@/lib/coberturas/adjuntos";

// Los archivos de un formulario: se abren por la ruta del servidor con sesión
// (nunca por un enlace directo a Storage), en otra pestaña.
export function ArchivosFormulario({ archivos }: { archivos: readonly ArchivoGuardado[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {archivos.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3">
          <span className="[overflow-wrap:anywhere]">
            {a.nombre} <span className="text-gris">({tamanoLegible(a.bytes)})</span>
          </span>
          <a
            href={`/coberturas/formularios/archivos/${a.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
            aria-label={`${TEXTOS_FORMULARIO.abrirArchivo}: ${a.nombre}`}
          >
            {TEXTOS_FORMULARIO.abrirArchivo}
          </a>
        </li>
      ))}
    </ul>
  );
}
