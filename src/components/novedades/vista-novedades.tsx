import Link from "next/link";
import type { DatosNovedades } from "@/lib/novedades";
import { diaMesLargo, fechaCorta, hoyAR, textoFaltan } from "@/lib/novedades/fechas";
import { TEXTOS } from "@/lib/novedades/textos";
import { EtiquetaImportante } from "@/components/novedades/etiqueta-importante";

// Día de publicación (en Argentina) de un comunicado.
const diaDePublicacion = (iso: string | null) => (iso ? fechaCorta(hoyAR(new Date(iso))) : "");

function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="rounded-medio border border-dashed border-linea bg-superficie px-5 py-6 text-gris sm:px-6">{children}</p>;
}

// /novedades: comunicados publicados (el más nuevo arriba), y efemérides y
// cumpleaños de los próximos 30 días.
export function VistaNovedades({ datos }: { datos: DatosNovedades }) {
  return (
    <div className="space-y-10">
      {datos.fallo && (
        <p role="status" className="aviso aviso-error text-sm">
          {TEXTOS.noSePudo}
        </p>
      )}

      {datos.recibeComunicados && (
        <section aria-labelledby="titulo-comunicados">
          <h3 id="titulo-comunicados" className="mb-3 text-xl font-semibold text-oscuro">
            {TEXTOS.comunicados}
          </h3>
          {datos.comunicados.length === 0 ? (
            <Vacio>{TEXTOS.sinComunicados}</Vacio>
          ) : (
            <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
              {datos.comunicados.map((c) => {
                const leido = c.leidoEn !== null;
                return (
                  <li key={c.id} className="border-b border-linea-suave last:border-b-0">
                    <Link
                      href={`/novedades/${c.id}`}
                      className={`group relative block px-5 py-4 hover:bg-superficie-2 sm:px-6 ${leido ? "" : "bg-rosa-suave"}`}
                    >
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                            leido ? "border border-linea bg-papel text-gris" : "bg-bordo text-white"
                          }`}
                        >
                          {leido ? TEXTOS.leido : c.pideConfirmacion ? TEXTOS.confirmaLectura : TEXTOS.sinLeer}
                        </span>
                        {c.importante && <EtiquetaImportante />}
                        <span className="text-sm text-gris">
                          {TEXTOS.publicado} el {diaDePublicacion(c.publicadoEn)}
                        </span>
                      </span>
                      <span className="mt-1.5 block font-semibold text-tinta [overflow-wrap:anywhere]">{c.titulo}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <div className="grid gap-10 md:grid-cols-2">
        <section aria-labelledby="titulo-efemerides">
          <h3 id="titulo-efemerides" className="mb-3 text-xl font-semibold text-oscuro">
            {TEXTOS.proximasEfemerides}
          </h3>
          {datos.efemerides.length === 0 ? (
            <Vacio>{TEXTOS.sinEfemerides}</Vacio>
          ) : (
            <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
              {datos.efemerides.map((e) => (
                <li key={e.id} className="border-b border-linea px-5 py-3 last:border-b-0 sm:px-6">
                  <p className="text-sm text-gris">
                    <span className="font-semibold text-tinta">{textoFaltan(e.faltan)}</span> ·{" "}
                    {diaMesLargo(Number(e.fecha.slice(8, 10)), Number(e.fecha.slice(5, 7)))}
                  </p>
                  <p className="font-semibold text-tinta">{e.titulo}</p>
                  {e.descripcion && <p className="mt-0.5 text-sm text-gris">{e.descripcion}</p>}
                  {e.enlace && (
                    <a
                      href={e.enlace}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-bordo underline-offset-4 hover:underline"
                    >
                      {TEXTOS.verMas}
                      <span className="sr-only"> sobre {e.titulo} (se abre en otra pestaña)</span>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="titulo-cumples">
          <h3 id="titulo-cumples" className="mb-3 text-xl font-semibold text-oscuro">
            {TEXTOS.proximosCumples}
          </h3>
          {datos.cumpleanos.length === 0 ? (
            <Vacio>{TEXTOS.sinCumples}</Vacio>
          ) : (
            <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
              {datos.cumpleanos.map((c) => (
                <li key={`${c.nombre}-${c.dia}-${c.mes}`} className="border-b border-linea px-5 py-3 last:border-b-0 sm:px-6">
                  <p className="text-sm text-gris">
                    <span className="font-semibold text-tinta">{textoFaltan(c.faltan)}</span> · {diaMesLargo(c.dia, c.mes)}
                  </p>
                  <p className="font-semibold text-tinta">{c.nombre}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
