import { rendimientoEnvase } from "@/lib/coberturas/dosis";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import type { LineaAutorizada } from "@/lib/coberturas/formularios/ficha";
import { textoCambioDosis } from "@/lib/coberturas/formularios/textos";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

// La medicación que autorizó el médico: con su fecha y sin botones de editar ni quitar.
export function MedicacionAutorizada({ lineas }: { lineas: readonly LineaAutorizada<{ id: number; descripcion: string }>[] }) {
  if (lineas.length === 0) return null;
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">{T.medicacionAutorizada}</h4>
      <p className="text-sm text-gris">{T.medicacionAutorizadaAyuda}</p>
      <ul className="divide-y divide-linea-suave">
        {lineas.map(({ linea, medicamento, autorizadoEn, autorizadoPor }) => {
          const rend = medicamento
            ? rendimientoEnvase({
                aDemanda: medicamento.a_demanda,
                dosisCantidad: medicamento.dosis_cantidad !== undefined && medicamento.dosis_cantidad !== null ? Number(medicamento.dosis_cantidad) : null,
                dosisUnidad: medicamento.dosis_unidad ?? null,
                envaseCantidad: medicamento.envase_cantidad !== undefined && medicamento.envase_cantidad !== null ? Number(medicamento.envase_cantidad) : null,
                envaseUnidad: medicamento.envase_unidad ?? null,
                concentracionValor: medicamento.concentracion_valor !== undefined && medicamento.concentracion_valor !== null ? Number(medicamento.concentracion_valor) : null,
                concentracionUnidad: medicamento.concentracion_unidad ?? null,
              })
            : null;
          return (
            <li key={linea.id} className="py-3">
              <p className="font-semibold text-tinta [overflow-wrap:anywhere]">{linea.descripcion}</p>
              {medicamento && (
                <p className="text-sm text-gris [overflow-wrap:anywhere]">
                  {medicamento.dosis_diaria} · {medicamento.posologia} · {T.campoCambioDosis} {textoCambioDosis(medicamento.cambio_dosis)}
                </p>
              )}
              {rend && <p className="text-xs font-semibold text-verde-texto [overflow-wrap:anywhere]">{rend.texto}</p>}
              <p className="text-xs text-gris">{T.autorizadaEl(autorizadoPor, autorizadoEn ? formatoFechaHoraAR(autorizadoEn) : null)}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
