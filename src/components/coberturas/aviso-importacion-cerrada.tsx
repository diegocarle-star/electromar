import Link from "next/link";
import type { CierreImportacion, Importacion } from "@/lib/coberturas/cierres";
import { TEXTOS_CIERRE as T } from "@/lib/coberturas/cierres-textos";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

const DESTINO: Record<Importacion, string> = { pedidos: "/coberturas/pedidos", padron: "/coberturas" };

// Lo que se ve en lugar del selector de archivo cuando la importación está cerrada:
// quién la cerró, cuándo, y a dónde ir ahora.
export function AvisoImportacionCerrada({ cual, cierre }: { cual: Importacion; cierre: CierreImportacion }) {
  const fecha = cierre.cerradoEn ? formatoFechaHoraAR(cierre.cerradoEn) : "";
  return (
    <div className="aviso aviso-ok max-w-[70ch] space-y-3" role="status">
      <h3 className="text-base font-semibold">{T.cerradaTitulo[cual]}</h3>
      <p>
        {T.cerradaPor(cierre.cerradoPorNombre, fecha)} {T.cerradaDetalle[cual]}
      </p>
      <Link href={DESTINO[cual]} className="boton inline-flex min-h-11 items-center">
        {T.enlace[cual]}
      </Link>
    </div>
  );
}
