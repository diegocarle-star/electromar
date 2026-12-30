import Link from "next/link";
import { hrefBandeja, type Paginacion } from "@/lib/coberturas/formularios/bandeja";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import type { VistaBandeja } from "@/lib/coberturas/formularios/tipos";

export function PaginacionBandeja({ vista, paginas }: { vista: VistaBandeja; paginas: Paginacion }) {
  if (paginas.paginas <= 1) return null;
  return (
    <nav aria-label="Páginas" className="mt-5 flex flex-wrap items-center justify-between gap-3">
      {paginas.hayAnterior ? (
        <Link href={hrefBandeja(vista, paginas.pagina - 1)} prefetch={false} className="boton-sec">
          ← {T.anterior}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-gris">{T.pagina(paginas.pagina, paginas.paginas)}</span>
      {paginas.haySiguiente ? (
        <Link href={hrefBandeja(vista, paginas.pagina + 1)} prefetch={false} className="boton-sec">
          {T.siguiente} →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
