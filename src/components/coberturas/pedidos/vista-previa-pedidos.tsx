import { ESTADOS_PEDIDO, NOMBRE_ESTADO_PEDIDO } from "@/lib/coberturas/estados";
import {
  NOMBRE_GRAVEDAD_PEDIDO,
  NOMBRE_PROBLEMA_PEDIDO,
  TEXTOS_IMPORTAR_PEDIDOS as T,
} from "@/lib/coberturas/importar-pedidos/textos";
import type { ProblemaPedido, ResultadoImportacionPedidos, TipoProblemaPedido } from "@/lib/coberturas/importar-pedidos/tipos";
import { CIRCUITOS, NOMBRE_CIRCUITO } from "@/lib/coberturas/textos";

const MAX_FILAS_PROBLEMAS = 200;

// Los avisos que piden una decisión van primero: los más frecuentes (fechas faltantes) no deben taparlos.
const PRIORIDAD_AVISOS: readonly TipoProblemaPedido[] = [
  "posible_duplicado",
  "adjudicacion_dudosa",
  "adjudicacion_sin_importe",
  "detalle_ausente",
  "fecha_dispensa_dudosa",
  "fecha_incoherente",
  "texto_largo",
  "monto_ilegible",
];

function ordenDeProblema(p: ProblemaPedido): number {
  if (p.gravedad === "bloqueante") return -1;
  const posicion = PRIORIDAD_AVISOS.indexOf(p.tipo);
  return posicion >= 0 ? posicion : PRIORIDAD_AVISOS.length;
}

function Dato({ titulo, valor }: { titulo: string; valor: number }) {
  return (
    <div className="panel p-4">
      <dt className="text-xs font-semibold text-gris">{titulo}</dt>
      <dd className="mt-1 text-xl font-bold text-oscuro tabular-nums">{valor}</dd>
    </div>
  );
}

function Lista({ titulo, filas }: { titulo: string; filas: { nombre: string; valor: number }[] }) {
  return (
    <section className="panel p-4">
      <h4 className="mb-2 text-sm font-semibold text-oscuro">{titulo}</h4>
      <ul className="space-y-1 text-sm">
        {filas.map((f) => (
          <li key={f.nombre} className="flex justify-between gap-4">
            <span>{f.nombre}</span>
            <span className="font-semibold tabular-nums">{f.valor}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function VistaPreviaPedidos({ resultado }: { resultado: ResultadoImportacionPedidos }) {
  const { resumen, problemas } = resultado;
  const bloqueantes = problemas.filter((p) => p.gravedad === "bloqueante").length;
  const visibles = [...problemas].sort((a, b) => ordenDeProblema(a) - ordenDeProblema(b)).slice(0, MAX_FILAS_PROBLEMAS);
  const porTipo = Object.entries(resumen.problemasPorTipo).map(([tipo, valor]) => ({
    nombre: NOMBRE_PROBLEMA_PEDIDO[tipo as TipoProblemaPedido],
    valor,
  }));

  return (
    <div className="space-y-6">
      <section aria-labelledby="imp-ped-resumen" className="space-y-4">
        <h3 id="imp-ped-resumen" className="subtitulo">
          {T.resumenTitulo}
        </h3>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Dato titulo={T.filasLeidas} valor={resumen.filasLeidas} />
          <Dato titulo={T.pedidosValidos} valor={resumen.pedidosValidos} />
          <Dato titulo={T.bloqueantes} valor={resumen.bloqueantes} />
          <Dato titulo={T.cotizaciones} valor={resumen.cotizaciones} />
        </dl>
        <div className="grid gap-4 md:grid-cols-3">
          <Lista titulo={T.porHoja} filas={resumen.hojas.map((h) => ({ nombre: h.nombre, valor: h.filas }))} />
          <Lista
            titulo={T.porEstado}
            filas={ESTADOS_PEDIDO.filter((e) => (resumen.porEstado[e] ?? 0) > 0).map((e) => ({
              nombre: NOMBRE_ESTADO_PEDIDO[e],
              valor: resumen.porEstado[e] ?? 0,
            }))}
          />
          <Lista
            titulo={T.porCircuito}
            filas={CIRCUITOS.filter((c) => (resumen.porCircuito[c] ?? 0) > 0).map((c) => ({
              nombre: NOMBRE_CIRCUITO[c],
              valor: resumen.porCircuito[c] ?? 0,
            }))}
          />
        </div>
      </section>

      <section aria-labelledby="imp-ped-drog" className="panel space-y-2 p-4">
        <h3 id="imp-ped-drog" className="text-sm font-semibold text-oscuro">
          {T.drogueriasTitulo} ({resumen.droguerias.length})
        </h3>
        <ul className="flex flex-wrap gap-2">
          {resumen.droguerias.map((d) => (
            <li key={d} className="rounded-[var(--radius-chico)] bg-tinte-neutro px-2.5 py-1 text-xs font-medium text-tinta">
              {d}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="imp-ped-prob" className="space-y-3">
        <h3 id="imp-ped-prob" className="subtitulo">
          {T.problemasTitulo} ({problemas.length})
        </h3>
        {problemas.length === 0 ? (
          <p className="aviso aviso-ok">{T.sinProblemas}</p>
        ) : (
          <>
            {bloqueantes > 0 && <p className="aviso aviso-atencion">{T.problemasBloqueantes(bloqueantes)}</p>}
            <Lista titulo={T.avisosPorMotivo} filas={porTipo} />
            <div className="tabla-contenedor">
              <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                <thead>
                  <tr>
                    <th scope="col">{T.columnaHoja}</th>
                    <th scope="col">{T.columnaFila}</th>
                    <th scope="col">{T.columnaProblema}</th>
                    <th scope="col">{T.columnaGravedad}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((p, i) => (
                    <tr key={`${p.hoja}-${p.fila}-${p.tipo}-${i}`} className="align-top">
                      <th scope="row" className="font-semibold">
                        {p.hoja}
                      </th>
                      <td>{p.fila === 0 ? T.hojaGeneral : p.fila}</td>
                      <td>{NOMBRE_PROBLEMA_PEDIDO[p.tipo]}</td>
                      <td className="whitespace-nowrap">{NOMBRE_GRAVEDAD_PEDIDO[p.gravedad]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {problemas.length > visibles.length && (
              <p className="text-sm text-gris">{T.masProblemas(problemas.length - visibles.length)}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
