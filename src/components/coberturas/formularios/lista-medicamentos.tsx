import { rendimientoEnvase } from "@/lib/coberturas/dosis";
import { TEXTOS_FORMULARIO } from "@/lib/coberturas/formularios/ficha-textos";
import { textoCambioDosis } from "@/lib/coberturas/formularios/textos";
import type { MedicamentoDetalle } from "@/lib/coberturas/formularios/tipos";

// Los medicamentos de un formulario ya cargado, con sus datos y rendimiento por envase si fue cargado.
export function ListaMedicamentos({ medicamentos }: { medicamentos: readonly MedicamentoDetalle[] }) {
  return (
    <ul className="divide-y divide-linea-suave text-sm">
      {medicamentos.map((m) => {
        const rend = rendimientoEnvase({
          aDemanda: m.a_demanda,
          dosisCantidad: m.dosis_cantidad !== undefined && m.dosis_cantidad !== null ? Number(m.dosis_cantidad) : null,
          dosisUnidad: m.dosis_unidad ?? null,
          envaseCantidad: m.envase_cantidad !== undefined && m.envase_cantidad !== null ? Number(m.envase_cantidad) : null,
          envaseUnidad: m.envase_unidad ?? null,
          concentracionValor: m.concentracion_valor !== undefined && m.concentracion_valor !== null ? Number(m.concentracion_valor) : null,
          concentracionUnidad: m.concentracion_unidad ?? null,
        });
        return (
          <li key={m.id} className="py-2">
            <p className="font-semibold text-tinta [overflow-wrap:anywhere]">
              {m.nombre_generico} <span className="font-normal text-gris">· {m.presentacion}</span>
            </p>
            <p className="text-gris [overflow-wrap:anywhere]">
              {TEXTOS_FORMULARIO.campoDosis}: {m.dosis_diaria} · {TEXTOS_FORMULARIO.campoCambioDosis} {textoCambioDosis(m.cambio_dosis)}
            </p>
            {rend && <p className="text-xs font-semibold text-verde-texto [overflow-wrap:anywhere]">{rend.texto}</p>}
            <p className="text-gris [overflow-wrap:anywhere]">
              {TEXTOS_FORMULARIO.campoPosologia}: {m.posologia}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
