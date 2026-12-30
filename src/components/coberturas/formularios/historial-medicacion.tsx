import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import type { LineaHistorialMedicacion } from "@/lib/coberturas/formularios-lectura";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

// La medicación que dejó de estar vigente, en un desplegable.
export function HistorialMedicacion({ lineas }: { lineas: readonly LineaHistorialMedicacion[] }) {
  if (lineas.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-bordo">
        {T.historialMedicacion} ({lineas.length})
      </summary>
      <ul className="mt-2 divide-y divide-linea-suave">
        {lineas.map((l) => (
          <li key={l.id} className="py-2">
            <p className="font-semibold text-tinta [overflow-wrap:anywhere]">{l.descripcion}</p>
            <p className="text-xs text-gris">
              {l.origen === "formulario" ? T.origenFormulario : T.origenArea} · {T.reemplazadaEl(formatoFechaHoraAR(l.archivadaEn))}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}
