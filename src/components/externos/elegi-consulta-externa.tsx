import Link from "next/link";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";

export function ElegiConsultaExterna({
  hrefNueva,
  puedeAbrir,
}: {
  hrefNueva: string;
  puedeAbrir: boolean;
}) {
  return (
    <div className="m-auto max-w-sm px-6 text-center">
      <h3 className="subtitulo">{TEXTOS_EXTERNOS.elegiUna}</h3>
      {puedeAbrir && (
        <Link href={hrefNueva} className="boton mt-4 min-h-11">
          {TEXTOS_EXTERNOS.nuevaConsulta}
        </Link>
      )}
    </div>
  );
}
