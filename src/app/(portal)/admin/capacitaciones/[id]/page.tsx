import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { getCapacitacion, getPreguntasEditor, getResultados } from "@/lib/capacitaciones";
import { DATOS_SERIE, rutaCapacitacion } from "@/lib/capacitaciones/series";
import { formatearFecha } from "@/lib/reportes";
import { FormBorrarCapacitacion, FormCapacitacion } from "@/components/capacitaciones/form-capacitacion";

export const metadata: Metadata = { title: "Editar capacitación" };

export default async function EditarCapacitacionPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirAdmin();
  const { id } = await params;
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero <= 0) notFound();

  const capacitacion = await getCapacitacion(numero);
  if (!capacitacion) notFound();
  const [preguntas, resultados] = await Promise.all([getPreguntasEditor(capacitacion), getResultados(numero)]);

  return (
    <div className="max-w-3xl">
      <Link
        href="/admin/capacitaciones"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        Volver a administrar capacitaciones
      </Link>
      <div className="mt-4 mb-8 flex flex-wrap items-end justify-between gap-4">
        <h2 className="titulo">Editar capacitación</h2>
        <Link href={rutaCapacitacion(capacitacion.id)} className="boton-sec">
          Ver cómo queda
        </Link>
      </div>

      <FormCapacitacion
        inicial={{
          id: capacitacion.id,
          titulo: capacitacion.titulo,
          descripcion: capacitacion.descripcion,
          videoId: capacitacion.videoId,
          publicada: capacitacion.publicada,
          orden: capacitacion.orden,
          serie: capacitacion.serie,
          preguntas,
        }}
      />

      {/* Multisoft no tiene cuestionario: no hay resultados que mostrar. */}
      {DATOS_SERIE[capacitacion.serie].conCuestionario && (
        <section className="mt-14" aria-labelledby="resultados">
          <h3 id="resultados" className="text-xl font-semibold text-oscuro">
            Resultados
          </h3>
          <p className="mt-1 mb-5 max-w-[68ch] text-gris">
            Una fila por persona. Como después de enviar se muestran las respuestas correctas, el primer intento es el
            que mejor dice cuánto sabía.
          </p>
          {resultados.length === 0 ? (
            <p className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-8 text-gris">
              Todavía no respondió nadie.
            </p>
          ) : (
            <div className="tabla-contenedor">
              <table className="w-full min-w-[36rem] text-left">
                <thead>
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Persona</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Primer intento</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Mejor</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Intentos</th>
                    <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Último</th>
                  </tr>
                </thead>
                <tbody>
                  {resultados.map((r) => (
                    <tr key={r.clave}>
                      <th scope="row" className="px-5 py-3 font-semibold text-tinta sm:px-6">
                        {r.nombre}
                        {r.usuario && <span className="ml-2 font-normal text-gris">{r.usuario}</span>}
                      </th>
                      <td className="px-3 py-3">
                        {r.primero.correctas} de {r.primero.total}
                      </td>
                      <td className="px-3 py-3">
                        {r.mejor.correctas} de {r.mejor.total}
                      </td>
                      <td className="px-3 py-3">{r.intentos}</td>
                      <td className="px-5 py-3 text-sm text-gris sm:px-6">
                        <time dateTime={r.ultimoEn}>{formatearFecha(r.ultimoEn)}</time>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="mt-14 panel" aria-labelledby="borrar">
        <h3 id="borrar" className="text-xl font-semibold text-oscuro">
          Borrar esta capacitación
        </h3>
        <p className="mt-1 mb-5 max-w-[65ch] text-gris">
          Si solo querés que no se vea, destildá “Publicada” arriba: así se conservan los resultados.
        </p>
        <FormBorrarCapacitacion id={capacitacion.id} />
      </section>
    </div>
  );
}
