import type { Complemento as Datos } from "@/lib/capacitaciones/series";

// Material que acompaña a las capacitaciones de un apartado: el manual en PDF
// o el curso del fabricante. Se abre en otra pestaña; los enlaces salen del
// código (series.ts), no de la base.
export function Complemento({ datos, boton }: { datos: Datos; boton: string }) {
  return (
    <section className="panel flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-lg font-semibold text-oscuro">{datos.titulo}</h3>
        <p className="mt-1 max-w-[62ch] leading-relaxed text-gris">{datos.texto}</p>
      </div>
      <a href={datos.enlace} target="_blank" rel="noopener noreferrer" className="boton-sec shrink-0 self-start sm:self-center">
        {boton}
        <span className="sr-only"> (se abre en otra pestaña)</span>
      </a>
    </section>
  );
}
