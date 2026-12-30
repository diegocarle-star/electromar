import Link from "next/link";
import type { ResumenLote } from "@/app/(portal)/coberturas/importar/acciones";
import { textoDeCodigo, TEXTOS_IMPORTAR as T } from "@/lib/coberturas/importar/textos";

export function PantallaResultado({ resumen, completo, error, onOtro }: { resumen: ResumenLote; completo: boolean; error: string; onOtro: () => void }) {
  const filas: [string, number][] = [
    [T.creados, resumen.creados],
    [T.actualizados, resumen.actualizados],
    [T.sinCambios, resumen.sinCambios],
    [T.conProblemas, resumen.conProblemas],
    [T.notasOmitidas, resumen.notasOmitidas],
  ];
  return (
    <div className="space-y-5">
      <h3 className="subtitulo">{T.resultadoTitulo}</h3>
      {!completo && <p className="aviso aviso-atencion">{T.resultadoParcial}</p>}
      {error && (
        <p role="alert" className="aviso aviso-error">
          {error}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {filas.map(([titulo, valor]) => (
          <div key={titulo}>
            <dt className="text-sm text-gris">{titulo}</dt>
            <dd className="text-xl font-semibold">{valor}</dd>
          </div>
        ))}
      </dl>
      {Object.keys(resumen.codigos).length > 0 && (
        <section aria-labelledby="imp-codigos">
          <h4 id="imp-codigos" className="mb-2 text-sm font-semibold">
            {T.codigosTitulo}
          </h4>
          <ul className="space-y-1 text-sm">
            {Object.entries(resumen.codigos).map(([codigo, n]) => (
              <li key={codigo}>
                {n} × {textoDeCodigo(codigo)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="flex flex-wrap gap-3">
        <Link href="/coberturas" className="boton">
          {T.irAlPadron}
        </Link>
        <button type="button" className="boton-sec" onClick={onOtro}>
          {T.importarOtro}
        </button>
      </div>
    </div>
  );
}
