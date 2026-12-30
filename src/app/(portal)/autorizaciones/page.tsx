import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FilaBandejaMedico } from "@/components/autorizaciones/fila-bandeja";
import { PaginacionBandeja } from "@/components/autorizaciones/paginacion-bandeja";
import { PestanasBandeja } from "@/components/autorizaciones/pestanas-bandeja";
import { exigirMedicoCoberturas } from "@/lib/auth";
import { getBandejaMedico } from "@/lib/coberturas/autorizaciones-lectura";
import { hrefBandeja, paginacion, paginaDeParametro, TAMANO_PAGINA, vistaDeParametro } from "@/lib/coberturas/formularios/bandeja";
import { resultadoDeParametro, TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";

// El título de la pestaña NO lleva nombres ni datos de salud.
export const metadata: Metadata = { title: T.nombre };

// La bandeja del médico: pendientes (el más viejo primero) y revisados. La
// vista y la página van en la dirección; nunca nombres ni datos de salud.
export default async function AutorizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; pagina?: string; resultado?: string }>;
}) {
  await exigirMedicoCoberturas();
  const parametros = await searchParams;
  const vista = vistaDeParametro(parametros.vista);
  const resultado = resultadoDeParametro(parametros.resultado);
  const pedida = paginaDeParametro(parametros.pagina);

  const bandeja = await getBandejaMedico(vista, (pedida - 1) * TAMANO_PAGINA);
  const paginas = paginacion(bandeja?.total ?? 0, pedida);
  // Una página que ya no existe (por ejemplo, se resolvieron los de la última): a la última que hay.
  if (bandeja && pedida > paginas.pagina) redirect(hrefBandeja(vista, paginas.pagina));

  return (
    <div className="max-w-3xl">
      <h2 className="titulo">{T.nombre}</h2>
      <p className="bajada">{T.bajada}</p>
      <p className="aviso aviso-atencion mt-4 max-w-[62ch]">{T.privacidad}</p>
      {resultado && (
        <p role="status" className="aviso aviso-ok mt-4">
          {resultado === "autorizado" ? T.resultadoAutorizado : T.resultadoRechazado}
        </p>
      )}
      <div className="mt-6">
        <PestanasBandeja actual={vista} total={bandeja?.total ?? 0} />
        {!bandeja ? (
          <p role="alert" className="aviso aviso-error">
            {T.errorCarga}
          </p>
        ) : bandeja.filas.length === 0 ? (
          <p className="panel text-sm text-gris">{vista === "pendientes" ? T.vacioPendientes : T.vacioRevisados}</p>
        ) : (
          <>
            <ul className="space-y-3">
              {bandeja.filas.map((fila) => (
                <FilaBandejaMedico key={fila.id} fila={fila} />
              ))}
            </ul>
            <PaginacionBandeja vista={vista} paginas={paginas} />
          </>
        )}
      </div>
    </div>
  );
}
