import { esTramoCorto } from "@/lib/vacaciones/calculo";
import { anticiparPedido, diasTexto, saldoTexto } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { SaldoVacaciones } from "@/lib/vacaciones/tipos";
import { fechaCorta } from "@/lib/novedades/fechas";

// Lo que la pantalla anticipa mientras se eligen las fechas (el control de verdad
// lo hace la base). Las fechas pueden caer en otro período: se dice cuál.
export function VistaPrevia({ desde, hasta, saldos }: { desde: string; hasta: string; saldos: readonly SaldoVacaciones[] }) {
  const previa = anticiparPedido(saldos, desde, hasta);
  if (!previa) return null;
  const { anio, dias, saldo, sinIngreso, disponible, queda } = previa;

  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      <p className="font-semibold">{T.dias(diasTexto(dias), anio)}</p>
      {sinIngreso && <p className="aviso aviso-atencion">{T.periodoSinIngreso(anio, fechaCorta(saldo!.fechaIngreso!))}</p>}
      {disponible !== null && queda !== null && (
        <>
          <p className={disponible < 0 ? "font-semibold text-error" : "text-gris"}>
            {T.disponibleEn(anio, saldoTexto(disponible))}
            {saldo!.pendientes > 0 ? ` ${T.enTramiteEn(diasTexto(saldo!.pendientes))}` : ""}
          </p>
          {queda < 0 ? (
            <p className="aviso aviso-error">{T.noAlcanza(diasTexto(-queda))}</p>
          ) : (
            <p>{T.teQuedarian(saldoTexto(queda))}</p>
          )}
        </>
      )}
      {esTramoCorto(dias) && <p className="aviso aviso-atencion">{T.tramoCorto}</p>}
    </div>
  );
}
