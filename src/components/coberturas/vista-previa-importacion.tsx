import type { ResultadoImportacion } from "@/lib/coberturas/importar/tipos";
import { NOMBRE_GRAVEDAD, NOMBRE_PROBLEMA, TEXTOS_IMPORTAR as T } from "@/lib/coberturas/importar/textos";
import { NOMBRE_PROGRAMA, PROGRAMAS } from "@/lib/coberturas/textos";

// Cuántos problemas se listan fila por fila (el resto se cuenta, no se muestra).
const MAXIMO_FILAS_LISTADAS = 200;

function Dato({ titulo, valor }: { titulo: string; valor: number }) {
  return (
    <div>
      <dt className="text-sm text-gris">{titulo}</dt>
      <dd className="text-xl font-semibold">{valor}</dd>
    </div>
  );
}

function Lista({ titulo, filas }: { titulo: string; filas: { nombre: string; valor: number }[] }) {
  return (
    <section className="tarjeta p-4">
      <h4 className="mb-2 text-sm font-semibold">{titulo}</h4>
      <ul className="space-y-1 text-sm">
        {filas.map((f) => (
          <li key={f.nombre} className="flex justify-between gap-4">
            <span>{f.nombre}</span>
            <span className="font-semibold">{f.valor}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Problemas({ resultado }: { resultado: ResultadoImportacion }) {
  const { problemas } = resultado;
  const bloqueantes = problemas.filter((p) => p.gravedad === "bloqueante").length;
  if (problemas.length === 0) return <p className="aviso aviso-ok">{T.sinProblemas}</p>;
  const visibles = problemas.slice(0, MAXIMO_FILAS_LISTADAS);
  return (
    <div className="space-y-3">
      {bloqueantes > 0 && <p className="aviso aviso-atencion">{T.problemasBloqueantes(bloqueantes)}</p>}
      <div className="tabla-contenedor">
        <table className="w-full min-w-[34rem] border-collapse text-left">
          <caption className="sr-only">{T.problemasTitulo}</caption>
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
              <tr key={`${p.hoja}-${p.fila}-${p.tipo}-${i}`} className="align-top text-sm">
                <th scope="row" className="font-semibold">
                  {p.hoja}
                </th>
                <td>{p.fila === 0 ? T.hojaGeneral : p.fila}</td>
                <td>{NOMBRE_PROBLEMA[p.tipo]}</td>
                <td className="whitespace-nowrap">{NOMBRE_GRAVEDAD[p.gravedad]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problemas.length > visibles.length && <p className="text-sm text-gris">{T.masProblemas(problemas.length - visibles.length)}</p>}
    </div>
  );
}

// Lo que se va a importar, antes de importar: cantidades, duplicados unidos,
// confidenciales (solo el código) y filas con problemas (hoja, fila y tipo).
export function VistaPreviaImportacion({ resultado }: { resultado: ResultadoImportacion }) {
  const { resumen } = resultado;
  return (
    <div className="space-y-6">
      <section aria-labelledby="imp-resumen">
        <h3 id="imp-resumen" className="subtitulo mb-3">
          {T.resumenTitulo}
        </h3>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Dato titulo={T.filasLeidas} valor={resumen.filasLeidas} />
          <Dato titulo={T.afiliadosUnicos} valor={resumen.afiliadosUnicos} />
          <Dato titulo={T.unidosEntreHojas} valor={resumen.unidosEntreHojas} />
          <Dato titulo={T.medicaciones} valor={resumen.medicaciones} />
        </dl>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Lista titulo={T.porHoja} filas={resumen.hojas.map((h) => ({ nombre: h.nombre, valor: h.filas }))} />
        <Lista titulo={T.porPrograma} filas={PROGRAMAS.map((p) => ({ nombre: NOMBRE_PROGRAMA[p], valor: resumen.porPrograma[p] }))} />
        <Lista
          titulo={T.formularios}
          filas={[
            { nombre: T.conFecha, valor: resumen.formularios.conFecha },
            { nombre: T.sinFecha, valor: resumen.formularios.sinFecha },
            { nombre: T.sinFormulario, valor: resumen.formularios.sinFormulario },
          ]}
        />
      </div>

      <section aria-labelledby="imp-conf">
        <h3 id="imp-conf" className="subtitulo mb-2">
          {T.confidenciales} ({resumen.codigosConfidenciales.length})
        </h3>
        {resumen.codigosConfidenciales.length === 0 ? (
          <p className="aviso">{T.sinConfidenciales}</p>
        ) : (
          <>
            <p className="mb-2 text-sm text-gris">{T.confidencialesAyuda}</p>
            <ul className="flex flex-wrap gap-2">
              {resumen.codigosConfidenciales.map((codigo) => (
                <li key={codigo} className="rounded-[var(--radius-chico)] bg-tinte-neutro px-2 py-1 font-mono text-sm">
                  {codigo}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="imp-problemas">
        <h3 id="imp-problemas" className="subtitulo mb-2">
          {T.problemasTitulo} ({resultado.problemas.length})
        </h3>
        <Problemas resultado={resultado} />
      </section>
    </div>
  );
}
