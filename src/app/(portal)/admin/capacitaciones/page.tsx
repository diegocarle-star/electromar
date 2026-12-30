import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getCapacitacionesAdmin } from "@/lib/capacitaciones";
import { DATOS_SERIE, rutaCapacitacion } from "@/lib/capacitaciones/series";

export const metadata: Metadata = { title: "Administrar capacitaciones" };

const AVISOS: Record<string, string> = {
  creada: "Capacitación creada. Abrila para comprobar que el video se reproduzca.",
  guardada: "Cambios guardados.",
  borrada: "Capacitación borrada.",
};

export default async function AdminCapacitacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  await exigirAdmin();
  const [capacitaciones, { ok }] = await Promise.all([getCapacitacionesAdmin(), searchParams]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="titulo">
            Administrar capacitaciones
          </h2>
          <p className="bajada">
            Cargá los videos de IA y de Botmaker (con sus preguntas) y las grabaciones de Multisoft, y mirá quién
            respondió.
          </p>
        </div>
        <Link href="/admin/capacitaciones/nueva" className="boton">
          Nueva capacitación
        </Link>
      </div>

      {ok && AVISOS[ok] && (
        <p role="status" className="aviso aviso-ok mt-6">
          {AVISOS[ok]}
        </p>
      )}

      <div className="mt-8">
        {capacitaciones.length === 0 ? (
          <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-10">
            <h3 className="text-lg font-semibold text-oscuro">Todavía no cargaste ninguna</h3>
            <p className="mt-2 max-w-[60ch] text-gris">
              Subí el video a YouTube como “No listado” y creá la primera con el botón de arriba.
            </p>
          </div>
        ) : (
          <div className="tabla-contenedor">
            <table className="w-full min-w-[46rem] text-left">
              <thead>
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold sm:px-6">Capacitación</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Apartado</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Estado</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Preguntas</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Respondieron</th>
                  <th scope="col" className="px-5 py-3 sm:px-6">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {capacitaciones.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="px-5 py-4 font-semibold text-tinta sm:px-6">{c.titulo}</th>
                    <td className="px-3 py-4 whitespace-nowrap">{DATOS_SERIE[c.serie].corto}</td>
                    <td className="px-3 py-4">
                      <span
                        className={`inline-block rounded-chico px-2 py-0.5 text-sm font-semibold ${
                          c.publicada ? "bg-oscuro text-white" : "border border-linea bg-papel text-gris"
                        }`}
                      >
                        {c.publicada ? "Publicada" : "Borrador"}
                      </span>
                    </td>
                    {DATOS_SERIE[c.serie].conCuestionario ? (
                      <>
                        <td className="px-3 py-4">{c.cantidadPreguntas}</td>
                        <td className="px-3 py-4">
                          {c.personas} {c.personas === 1 ? "persona" : "personas"}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-4 text-gris">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">Sin preguntas</span>
                        </td>
                        <td className="px-3 py-4 text-gris">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">No aplica</span>
                        </td>
                      </>
                    )}
                    <td className="px-5 py-4 text-right whitespace-nowrap sm:px-6">
                      <Link
                        href={rutaCapacitacion(c.id)}
                        className="mr-4 text-sm font-semibold text-bordo underline-offset-4 hover:underline"
                      >
                        Ver
                      </Link>
                      <Link href={`/admin/capacitaciones/${c.id}`} className="boton-sec">
                        Editar y resultados
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
