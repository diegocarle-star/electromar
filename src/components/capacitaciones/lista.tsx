import Link from "next/link";
import type { ResumenCapacitacion } from "@/lib/capacitaciones";
import { DATOS_SERIE, rutaCapacitacion, type Serie } from "@/lib/capacitaciones/series";

// Lista de capacitaciones de un apartado. Las de IA y Botmaker muestran
// cómo le fue a cada uno con el cuestionario; la de Multisoft no tiene
// cuestionario, así que no muestra nada de eso.
export function ListaCapacitaciones({
  serie,
  capacitaciones,
}: {
  serie: Serie;
  capacitaciones: ResumenCapacitacion[];
}) {
  const { vacio, conCuestionario } = DATOS_SERIE[serie];
  if (capacitaciones.length === 0) {
    return (
      <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
        <h3 className="text-lg font-semibold text-oscuro">{vacio.titulo}</h3>
        <p className="mt-2 max-w-[60ch] text-gris">{vacio.texto}</p>
      </div>
    );
  }

  return (
    <ul className="overflow-hidden rounded-grande border border-linea-suave bg-superficie shadow-tarjeta">
      {capacitaciones.map((c) => (
        <li
          key={c.id}
          className="group relative grid gap-4 border-b border-linea px-5 py-5 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center sm:px-6"
        >
          <div>
            <h3 className="text-[1.15rem] font-semibold text-tinta">
              {c.titulo}
              {!c.publicada && (
                <span className="ml-2 rounded-chico bg-papel px-1.5 py-0.5 align-middle text-xs font-semibold text-gris">
                  Borrador
                </span>
              )}
            </h3>
            {c.descripcion && <p className="mt-1 line-clamp-2 max-w-[62ch] leading-relaxed text-gris">{c.descripcion}</p>}
            {conCuestionario && (
              <p className="mt-2 text-sm">
                {c.cantidadPreguntas === 0 ? (
                  <span className="text-gris">Solo video</span>
                ) : c.mejor ? (
                  <span className="font-semibold text-ok">
                    Hecha: {c.mejor.correctas} de {c.mejor.total} bien
                  </span>
                ) : (
                  <span className="text-gris">
                    Sin hacer · {c.cantidadPreguntas} {c.cantidadPreguntas === 1 ? "pregunta" : "preguntas"}
                  </span>
                )}
              </p>
            )}
          </div>
          <Link
            href={rutaCapacitacion(c.id)}
            className="boton-sec justify-self-start"
            aria-label={`Ver ${c.titulo}`}
          >
            Ver
          </Link>
        </li>
      ))}
    </ul>
  );
}
