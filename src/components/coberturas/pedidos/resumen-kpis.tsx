import type { ResumenKpis as DatosKpis } from "@/lib/coberturas/kpis";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";
import type { ResumenSur } from "@/lib/coberturas/sur";
import { TEXTOS } from "@/lib/coberturas/textos";

function TarjetaKpi({ etiqueta, valor, nota }: { etiqueta: string; valor: string; nota?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs font-semibold text-gris">{etiqueta}</p>
      <p className="mt-1 text-lg font-bold text-oscuro tabular-nums">{valor}</p>
      {nota && <p className="mt-1 text-xs text-gris">{nota}</p>}
    </div>
  );
}

// Indicadores de TODO lo que cumple los filtros (los calcula la base), no solo de la página.
export function ResumenKpis({ kpis, sur }: { kpis: DatosKpis; sur: ResumenSur }) {
  return (
    <section aria-label="Indicadores de pedidos" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <TarjetaKpi
        etiqueta={TEXTOS_PEDIDOS.kpiActivos}
        valor={String(kpis.activos)}
        nota={`${kpis.dispensados} ${TEXTOS_PEDIDOS.kpiDispensados.toLowerCase()}`}
      />
      <TarjetaKpi
        etiqueta={TEXTOS_PEDIDOS.kpiPromCompra}
        valor={kpis.promedioDiasCompra !== null ? TEXTOS_PEDIDOS.kpiDias(kpis.promedioDiasCompra) : TEXTOS.dniOculto}
      />
      <TarjetaKpi
        etiqueta={TEXTOS_PEDIDOS.kpiPromDispensa}
        valor={kpis.promedioDiasDispensa !== null ? TEXTOS_PEDIDOS.kpiDias(kpis.promedioDiasDispensa) : TEXTOS.dniOculto}
      />
      <TarjetaKpi
        etiqueta={TEXTOS_PEDIDOS.kpiAhorroGuia}
        valor={formatoMoneda(kpis.ahorroTotalVsGuia)}
      />
      <TarjetaKpi
        etiqueta={TEXTOS_PEDIDOS.kpiSurRecuperable}
        valor={formatoMoneda(sur.totalRecuperable)}
        nota={TEXTOS_PEDIDOS.surResumenDetalle(
          sur.pendiente.cantidad,
          sur.presentado.cantidad,
          sur.cobrado.cantidad,
        )}
      />
    </section>
  );
}
