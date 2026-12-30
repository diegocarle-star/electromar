import Link from "next/link";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";
import { textoRechazadosSinCorregir } from "@/lib/coberturas/formularios/rechazados";
import type { RechazadoParaCorregir } from "@/lib/coberturas/formularios-lectura";

// Aviso de los formularios que el médico rechazó y todavía nadie corrigió.
export function RechazadosParaCorregir({ rechazados }: { rechazados: readonly RechazadoParaCorregir[] }) {
  if (rechazados.length === 0) return null;
  return (
    <section aria-labelledby="cob-rechazados" className="aviso aviso-atencion mb-6 space-y-2">
      <h3 id="cob-rechazados" className="font-semibold">
        {textoRechazadosSinCorregir(rechazados.length)}
      </h3>
      <ul className="divide-y divide-borde-atencion text-sm">
        {rechazados.map((r) => (
          <li key={r.solicitudId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="[overflow-wrap:anywhere]">
              <span className="font-semibold">{r.nombre}</span>
              {r.decididoEn && <span className="text-gris"> · rechazado el {formatoFechaHoraAR(r.decididoEn)}</span>}
            </span>
            <Link href={`/coberturas/afiliados/${r.afiliadoId}/formulario?corregir=${r.solicitudId}`} className="boton-sec chico">
              Corregir y volver a enviar
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
