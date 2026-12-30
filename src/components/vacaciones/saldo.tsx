import { fechaCorta } from "@/lib/novedades/fechas";
import { antiguedadTexto } from "@/lib/vacaciones/calculo";
import { ajusteTexto, convenioTexto, diasTexto, saldoTexto } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { AjusteVacaciones, SaldoVacaciones } from "@/lib/vacaciones/tipos";

function Numero({ rotulo, valor, negativo = false }: { rotulo: string; valor: string; negativo?: boolean }) {
  return (
    <div className="panel">
      <dt className="text-sm font-semibold text-gris">{rotulo}</dt>
      <dd
        className={`mt-2 font-bold tabular-nums tracking-tight [overflow-wrap:anywhere] ${
          negativo ? "text-2xl text-error" : "text-[32px] leading-none text-oscuro"
        }`}
      >
        {valor}
      </dd>
    </div>
  );
}

// Los números grandes de un período. Solo con saldo calculado (con fecha de ingreso).
export function TarjetasSaldo({ saldo, deOtro = false }: { saldo: SaldoVacaciones; deOtro?: boolean }) {
  if (saldo.corresponden === null || saldo.disponible === null) return null;
  return (
    <section aria-label={T.periodo(saldo.anio)} className="space-y-3">
      <h3 className="subtitulo">{T.periodo(saldo.anio)}</h3>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Numero rotulo={deOtro ? T.correspondenDeOtro : T.corresponden} valor={diasTexto(saldo.corresponden)} />
        <Numero rotulo={T.tomados} valor={diasTexto(saldo.aprobados)} />
        <Numero rotulo={T.disponible} valor={saldoTexto(saldo.disponible)} negativo={saldo.disponible < 0} />
      </dl>
      {saldo.pendientes > 0 && (
        <p className="text-sm font-semibold text-bordo">
          {T.enTramite}: {diasTexto(saldo.pendientes)}
        </p>
      )}
    </section>
  );
}

// De dónde sale el número: ingreso, antigüedad, días trabajados y ajustes.
export function DeDondeSale({
  saldo,
  ajustes,
  hoy,
  deOtro = false,
}: {
  saldo: SaldoVacaciones;
  ajustes: readonly AjusteVacaciones[];
  hoy: string;
  deOtro?: boolean;
}) {
  if (saldo.fechaIngreso === null) return null;
  const texto = deOtro ? T.antiguedadDeOtro : saldo.fechaIngreso > hoy ? T.antiguedadFutura : T.antiguedad;
  const convenio = convenioTexto(saldo);
  const delPeriodo = ajustes.filter((a) => a.anio === saldo.anio);
  return (
    <div className="space-y-2 text-sm">
      <p>{texto(fechaCorta(saldo.fechaIngreso), saldo.anio, antiguedadTexto(saldo.fechaIngreso, saldo.anio))}</p>
      {saldo.trabajados !== null && <p className="text-gris">{T.trabajados(diasTexto(saldo.trabajados), saldo.trabajadosAMano)}</p>}
      {convenio && <p>{convenio}</p>}
      {delPeriodo.length > 0 && (
        <div>
          <p className="font-semibold">{T.ajustes}</p>
          <ul className="mt-1 space-y-1">
            {delPeriodo.map((a) => (
              <li key={a.id} className="[overflow-wrap:anywhere]">
                <span className="font-semibold tabular-nums">{ajusteTexto(a.dias)}</span>: {a.motivo}
                <span className="text-gris"> · {a.autorNombre}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
