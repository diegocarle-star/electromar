import Link from "next/link";
import { hrefBandeja } from "@/lib/coberturas/formularios/bandeja";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import type { VistaBandeja } from "@/lib/coberturas/formularios/tipos";

const VISTAS: { vista: VistaBandeja; texto: string }[] = [
  { vista: "pendientes", texto: T.pendientes },
  { vista: "revisados", texto: T.revisados },
];

// Pendientes o revisados. La vista elegida va en la dirección (sin datos).
export function PestanasBandeja({ actual, total }: { actual: VistaBandeja; total: number }) {
  return (
    <nav aria-label={T.pestanas} className="mb-5 flex flex-wrap items-center gap-2">
      {VISTAS.map(({ vista, texto }) => (
        <Link
          key={vista}
          href={hrefBandeja(vista)}
          prefetch={false}
          aria-current={vista === actual ? "page" : undefined}
          className={`inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-chico)] px-4 text-sm font-semibold ${
            vista === actual ? "bg-verde-suave text-verde-texto" : "text-tinta hover:bg-tinte-neutro"
          }`}
        >
          {texto}
          {vista === actual && <span className="text-xs font-semibold">({total})</span>}
        </Link>
      ))}
    </nav>
  );
}
