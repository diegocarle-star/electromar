import { rendimientoEnvase } from "@/lib/coberturas/dosis";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import { compararMedicacion, type FilaComparacion } from "@/lib/coberturas/formularios/comparar";
import { NOMBRE_RESULTADO_COMPARACION } from "@/lib/coberturas/formularios/textos";
import type { MedicacionAnterior, MedicamentoDetalle } from "@/lib/coberturas/formularios/tipos";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

const ETIQUETA_CAMPO = { presentacion: "Presentación", dosis_diaria: "Dosis diaria", posologia: "Posología" } as const;

// El cambio de dosis tiene que verse sin buscarlo: en bordó y con las letras en mayúscula.
function CambioDeDosis({ cambia }: { cambia: boolean }) {
  return cambia ? (
    <span className="inline-flex min-h-[26px] items-center rounded-[13px] border border-borde-atencion bg-rosa-suave px-3 text-xs font-bold text-bordo">
      <span aria-hidden="true">! </span>
      {T.cambioDosisSi}
    </span>
  ) : (
    <span className="text-xs font-semibold text-gris">{T.cambioDosisNo}</span>
  );
}

function Fila({ fila }: { fila: FilaComparacion }) {
  const { medicamento: m, anterior, resultado } = fila;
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
    <li className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-semibold text-oscuro [overflow-wrap:anywhere]">
          {m.nombre_generico} <span className="font-normal text-gris">· {m.presentacion}</span>
        </p>
        <CambioDeDosis cambia={m.cambio_dosis} />
        <span className={`text-xs font-semibold ${resultado === "cambia" ? "text-bordo" : "text-gris"}`}>{NOMBRE_RESULTADO_COMPARACION[resultado]}</span>
      </div>
      <p className="text-sm text-tinta [overflow-wrap:anywhere]">
        {ETIQUETA_CAMPO.dosis_diaria}: {m.dosis_diaria}
      </p>
      {rend && <p className="text-xs font-semibold text-verde-texto [overflow-wrap:anywhere]">{rend.texto}</p>}
      <p className="text-sm text-tinta [overflow-wrap:anywhere]">
        {ETIQUETA_CAMPO.posologia}: {m.posologia}
      </p>
      {anterior &&
        fila.cambios.map((campo) => (
          <p key={campo} className="text-sm text-gris [overflow-wrap:anywhere]">
            {T.antes} · {ETIQUETA_CAMPO[campo]}: {anterior[campo] ?? "—"}
          </p>
        ))}
      {fila.noCoincideCambioDosis && <p className="aviso aviso-atencion text-sm">{T.noCoincide}</p>}
    </li>
  );
}

// Los medicamentos del formulario, uno por uno, comparados con la medicación
// que había antes (la del último formulario autorizado o, si no hubo, la del área).
export function MedicamentosComparados({ medicamentos, anterior }: { medicamentos: readonly MedicamentoDetalle[]; anterior: MedicacionAnterior | null }) {
  const comparacion = compararMedicacion(medicamentos, anterior);
  const origen = !anterior
    ? T.sinMedicacionAnterior
    : anterior.origen === "formulario" && anterior.autorizada_en
      ? T.medicacionAnteriorFormulario(formatoFechaHoraAR(anterior.autorizada_en))
      : T.medicacionAnteriorArea;
  return (
    <section aria-labelledby="aut-medicamentos" className="panel">
      <h3 id="aut-medicamentos" className="subtitulo">
        {T.seccionMedicamentos}
      </h3>
      <p className="mt-1 text-sm text-gris">{origen}</p>
      <ul className="mt-2 divide-y divide-linea-suave">
        {comparacion.filas.map((fila) => (
          <Fila key={fila.medicamento.id} fila={fila} />
        ))}
      </ul>
      {comparacion.suspendidos.length > 0 && (
        <div className="mt-3 border-t border-linea-suave pt-3 text-sm">
          <h4 className="font-semibold text-bordo">{T.suspendidos}</h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-tinta">
            {comparacion.suspendidos.map((l) => (
              <li key={l.descripcion} className="[overflow-wrap:anywhere]">
                {l.descripcion}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
