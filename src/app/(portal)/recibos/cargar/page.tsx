import type { Metadata } from "next";
import Link from "next/link";
import { modoDemo } from "@/lib/recibos";
import { exigirCargaRecibos, getLotes } from "@/lib/recibos-carga";
import { etiquetaPeriodo, etiquetaTipo, fechaCorta } from "@/lib/recibos/formato";
import { FormNuevoLote } from "@/components/recibos/form-nuevo-lote";
import { AvisoDemoCarga } from "@/components/recibos/aviso-demo-carga";

export const metadata: Metadata = { title: "Cargar recibos" };

const AVISOS: Record<string, string> = { borrada: "Carga vacía borrada." };

// Mes anterior (en hora de Argentina): es el que se suele liquidar.
function mesAnterior() {
  const [anio, mes] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-")
    .map(Number);
  return mes === 1 ? { anio: anio - 1, mes: 12 } : { anio, mes: mes - 1 };
}

export default async function CargarRecibosPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await exigirCargaRecibos();
  const [{ lotes, error }, { ok }] = await Promise.all([getLotes(), searchParams]);
  const { anio, mes } = mesAnterior();

  return (
    <>
      <Link href="/recibos" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a mis recibos
      </Link>
      <h2 className="mt-4 titulo">Cargar recibos</h2>
      <p className="bajada">
        Subí los PDF de un período, revisá a quién corresponde cada uno y publicalos. Cada persona ve solo el suyo.
      </p>

      {modoDemo() && <AvisoDemoCarga />}
      {ok && AVISOS[ok] && (
        <p role="status" className="aviso aviso-ok mt-6">
          {AVISOS[ok]}
        </p>
      )}

      <section aria-labelledby="nueva" className="mt-8 panel">
        <h3 id="nueva" className="mb-4 text-xl font-semibold text-oscuro">Nueva carga</h3>
        <FormNuevoLote anio={anio} mes={mes} />
      </section>

      <section aria-labelledby="cargas" className="mt-10">
        <h3 id="cargas" className="text-xl font-semibold text-oscuro">Cargas</h3>
        <div className="mt-3">
          {error ? (
            <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
              <p className="font-semibold text-oscuro">No pudimos leer las cargas.</p>
              <p className="mt-1 text-gris">Probá de nuevo en un rato. Si sigue pasando, avisá a Sistemas.</p>
            </div>
          ) : lotes.length === 0 ? (
            <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
              <p className="font-semibold text-oscuro">Todavía no hay cargas.</p>
              <p className="mt-1 text-gris">Elegí el período arriba y tocá “Nueva carga”.</p>
            </div>
          ) : (
            <div className="tabla-contenedor">
              <table className="w-full min-w-[40rem] text-left">
                <thead>
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Período</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Tipo</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Estado</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Recibos</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Abiertos</th>
                    <th scope="col" className="px-5 py-3 sm:px-6"><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {lotes.map((l) => (
                    <tr key={l.id}>
                      <th scope="row" className="px-5 py-4 font-semibold text-tinta sm:px-6">{etiquetaPeriodo(l.periodo)}</th>
                      <td className="px-3 py-4">{etiquetaTipo(l.tipo)}</td>
                      <td className="px-3 py-4">
                        {l.estado === "publicado" ? (
                          <span className="inline-block rounded-chico bg-oscuro px-2 py-0.5 text-sm font-semibold text-white">
                            Publicado
                          </span>
                        ) : (
                          <span className="inline-block rounded-chico border border-linea bg-papel px-2 py-0.5 text-sm font-semibold text-gris">
                            Borrador
                          </span>
                        )}
                        {l.publicadoEn && <span className="mt-1 block text-sm text-gris">{fechaCorta(l.publicadoEn)}</span>}
                      </td>
                      <td className="px-3 py-4">
                        {l.asignados}
                        {l.recibos > l.asignados && <span className="block text-sm text-gris">+{l.recibos - l.asignados} sin asignar</span>}
                      </td>
                      <td className="px-3 py-4">{l.estado === "publicado" ? `${l.vistos} de ${l.asignados}` : <span className="text-gris">—</span>}</td>
                      <td className="px-5 py-4 text-right sm:px-6">
                        <Link href={`/recibos/cargar/${l.id}`} className="boton-sec">
                          {l.estado === "publicado" ? "Seguimiento" : "Continuar"}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
