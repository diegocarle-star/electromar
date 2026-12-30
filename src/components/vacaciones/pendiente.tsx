import { rangoTexto } from "@/components/inasistencias/formato";
import { esTramoCorto } from "@/lib/vacaciones/calculo";
import { anticiparAprobacion, faltaIngreso, saldoTexto } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { PendienteVacaciones } from "@/lib/vacaciones/tipos";
import { ResolverPedido } from "./acciones-pedido";
import { AvisoFaltaIngreso } from "./aviso-falta-ingreso";
import { TarjetaPedido } from "./tarjeta-pedido";

// Un pedido por resolver, con lo que hace falta para decidir. El propio va sin botones.
export function TarjetaPendiente({ pedido: p, propio }: { pedido: PendienteVacaciones; propio: boolean }) {
  const previa = anticiparAprobacion(p.saldo, p.dias);
  const sinIngreso = faltaIngreso(p.saldo);

  return (
    <TarjetaPedido pedido={p} conNombre>
      {sinIngreso ? (
        <AvisoFaltaIngreso propio={propio} perfilId={p.perfilId} />
      ) : previa === null ? (
        <p className="text-gris">{T.sinSaldo}</p>
      ) : (
        <p>
          {T.saldoAntes(saldoTexto(previa.disponible))}{" "}
          <span className={previa.queda < 0 ? "font-semibold text-error" : "font-semibold"}>{T.saldoDespues(saldoTexto(previa.queda))}</span>
        </p>
      )}
      {p.mismasAreas.length === 0 ? (
        <p className="text-gris">{T.nadieMasEnAreas}</p>
      ) : (
        <div>
          <p>{T.mismasAreas}</p>
          <ul className="mt-1 list-disc pl-5">
            {p.mismasAreas.map((m) => (
              <li key={`${m.nombre}-${m.desde}`}>
                {m.nombre}: {rangoTexto(m.desde, m.hasta)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {p.cruzaInasistencia && <p className="aviso aviso-atencion">{T.cruce}</p>}
      {esTramoCorto(p.dias) && <p className="aviso aviso-atencion">{T.tramoCorto}</p>}
      {propio ? <p className="font-semibold">{T.loResuelveOtro}</p> : <ResolverPedido id={p.id} persona={p.perfilNombre} sinIngreso={sinIngreso} />}
    </TarjetaPedido>
  );
}
