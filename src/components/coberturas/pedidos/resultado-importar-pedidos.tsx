import Link from "next/link";
import type { ResumenLotePedidos } from "@/app/(portal)/coberturas/pedidos/importar/acciones";
import { textoDeCodigoImportarPedido, TEXTOS_IMPORTAR_PEDIDOS as T } from "@/lib/coberturas/importar-pedidos/textos";

export function ResultadoImportarPedidos({
  resumen,
  completo,
  error,
  onOtro,
}: {
  resumen: ResumenLotePedidos;
  completo: boolean;
  error: string;
  onOtro: () => void;
}) {
  const codigos = Object.entries(resumen.codigos);
  return (
    <div className="space-y-6">
      <section aria-labelledby="imp-ped-res" className="space-y-4">
        <h3 id="imp-ped-res" className="subtitulo">
          {T.resultadoTitulo}
        </h3>
        {completo ? (
          <p role="status" className={`aviso ${resumen.conProblemas > 0 ? "aviso-atencion" : "aviso-ok"}`}>
            {T.pedidosCreados}: {resumen.creados} · {T.pedidosSinCambios}: {resumen.sinCambios}.
          </p>
        ) : (
          <p role="alert" className="aviso aviso-error">
            {error || T.resultadoParcial}
          </p>
        )}

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.pedidosCreados}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.creados}</dd>
          </div>
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.pedidosSinCambios}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.sinCambios}</dd>
          </div>
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.cotizacionesCreadas}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.cotizacionesCreadas}</dd>
          </div>
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.afiliadosCreados}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.afiliadosCreados}</dd>
          </div>
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.drogueriasCreadas}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.drogueriasCreadas}</dd>
          </div>
          <div className="panel p-4">
            <dt className="text-xs font-semibold text-gris">{T.filasConErrorRpc}</dt>
            <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{resumen.conProblemas}</dd>
          </div>
        </dl>

        {codigos.length > 0 && (
          <ul className="space-y-1 text-sm text-error">
            {codigos.map(([c, cant]) => (
              <li key={c}>
                {textoDeCodigoImportarPedido(c)}: {cant}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-3">
        <Link href="/coberturas/pedidos" className="boton">
          {T.irAPedidos}
        </Link>
        <button type="button" className="boton-sec" onClick={onOtro}>
          {T.elegirOtro}
        </button>
      </div>
    </div>
  );
}
