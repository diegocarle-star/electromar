import Link from "next/link";
import {
  agruparPorAnio,
  etiquetaPeriodo,
  etiquetaTipo,
  fechaCorta,
  reciboNuevo,
  type MiRecibo,
} from "@/lib/recibos/formato";

// Los enlaces al PDF son <a> comunes y NO <Link>: Next "adelanta" la carga de
// los <Link> que aparecen en pantalla, y acá eso marcaría el recibo como
// visto sin que la persona lo haya abierto.
const rutaPdf = (id: string, descargar = false) => `/recibos/${id}/pdf${descargar ? "?descargar=1" : ""}`;

function Estado({ recibo }: { recibo: MiRecibo }) {
  if (recibo.vistoEn === null) {
    return (
      <span className="inline-block rounded-chico bg-bordo px-2 py-0.5 text-sm font-semibold text-white">
        Nuevo
      </span>
    );
  }
  return <span className="text-sm text-gris">Visto el {fechaCorta(recibo.vistoEn)}</span>;
}

export function VistaRecibos({
  recibos,
  origen,
  error = false,
  cargaRecibos = false,
}: {
  recibos: MiRecibo[];
  origen: "base" | "demo";
  error?: boolean;
  cargaRecibos?: boolean;
}) {
  const nuevo = reciboNuevo(recibos);
  const grupos = agruparPorAnio(recibos);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">Mis recibos</h2>
          <p className="bajada">
            Tus recibos de sueldo, para ver y descargar. Solo vos y el área que los carga pueden ver tus recibos.
          </p>
        </div>
        {cargaRecibos && (
          <Link href="/recibos/cargar" className="boton-sec">
            Cargar recibos
          </Link>
        )}
      </div>

      {origen === "demo" && (
        <p role="status" className="aviso aviso-atencion mt-6">
          <strong className="font-semibold">Datos de ejemplo.</strong> Lo que ves son recibos inventados para revisar la
          pantalla: todavía no hay recibos reales cargados.
        </p>
      )}

      {error ? (
        <div className="mt-8 rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
          <h3 className="text-lg font-semibold text-oscuro">No pudimos cargar tus recibos</h3>
          <p className="mt-2 max-w-[60ch] text-gris">Probá de nuevo en un rato. Si sigue pasando, avisá a Sistemas.</p>
        </div>
      ) : recibos.length === 0 ? (
        <div className="mt-8 rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
          <h3 className="text-lg font-semibold text-oscuro">Todavía no tenés recibos cargados</h3>
          <p className="mt-2 max-w-[60ch] text-gris">Cuando se publique el primero, va a aparecer acá.</p>
        </div>
      ) : (
        <>
          {nuevo && (
            <section
              aria-labelledby="recibo-nuevo"
              className="destacada mt-8"
            >
              {/* "Recibo nuevo" va como etiqueta al lado del título, no arriba. */}
              <h3 id="recibo-nuevo" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[1.35rem] font-semibold text-oscuro">
                {etiquetaTipo(nuevo.tipo)} · {etiquetaPeriodo(nuevo.periodo)}
                <span className="etiqueta-nuevo">Recibo nuevo</span>
              </h3>
              {nuevo.disponibleDesde && (
                <p className="mt-1 text-gris">Disponible desde el {fechaCorta(nuevo.disponibleDesde)}.</p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={rutaPdf(nuevo.id)} target="_blank" rel="noopener" className="boton">
                  Ver recibo
                </a>
                <a href={rutaPdf(nuevo.id, true)} className="boton-sec">
                  Descargar PDF
                </a>
              </div>
            </section>
          )}

          {grupos.map((grupo) => (
            <section key={grupo.anio} aria-labelledby={`anio-${grupo.anio}`} className="mt-10">
              <h3 id={`anio-${grupo.anio}`} className="text-xl font-semibold text-oscuro">
                {grupo.anio}
              </h3>
              <div className="mt-3 overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
                {/* Títulos de columna: solo en pantallas anchas. En el celular
                    cada recibo se lee como una tarjeta de la lista. */}
                <div
                  aria-hidden="true"
                  className="hidden border-b border-linea px-6 py-3 text-sm font-semibold text-gris sm:grid sm:grid-cols-[1.4fr_1fr_1.1fr_1.2fr_auto] sm:gap-4"
                >
                  <span>Período</span>
                  <span>Tipo</span>
                  <span>Disponible desde</span>
                  <span>Estado</span>
                  <span className="w-[9.5rem]" />
                </div>
                <ul>
                  {grupo.recibos.map((r) => {
                    const titulo = `${etiquetaTipo(r.tipo)} de ${etiquetaPeriodo(r.periodo).toLowerCase()}`;
                    return (
                      <li
                        key={r.id}
                        className="grid gap-x-4 gap-y-1 border-b border-linea px-5 py-4 last:border-b-0 sm:grid-cols-[1.4fr_1fr_1.1fr_1.2fr_auto] sm:items-center sm:px-6"
                      >
                        <span className="font-semibold text-tinta">{etiquetaPeriodo(r.periodo)}</span>
                        <span>{etiquetaTipo(r.tipo)}</span>
                        <span className="text-gris">
                          <span className="sm:hidden">Disponible desde el </span>
                          {fechaCorta(r.disponibleDesde) || "Sin fecha"}
                        </span>
                        <span>
                          <Estado recibo={r} />
                        </span>
                        <span className="mt-2 flex items-center gap-4 sm:mt-0 sm:w-[9.5rem] sm:justify-end">
                          <a
                            href={rutaPdf(r.id)}
                            target="_blank"
                            rel="noopener"
                            className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                            aria-label={`Ver ${titulo}`}
                          >
                            Ver
                          </a>
                          <a href={rutaPdf(r.id, true)} className="boton-sec" aria-label={`Descargar el PDF: ${titulo}`}>
                            PDF
                          </a>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
