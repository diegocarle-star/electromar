import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getCapacitacion, getMejorIntento } from "@/lib/capacitaciones";
import { DATOS_SERIE } from "@/lib/capacitaciones/series";
import { Complemento } from "@/components/capacitaciones/complemento";
import { Video } from "@/components/capacitaciones/video";
import { Cuestionario } from "@/components/capacitaciones/cuestionario";

export const metadata: Metadata = { title: "Capacitación" };

// Una capacitación de cualquier apartado. Las de Multisoft no tienen
// cuestionario (la base no las deja guardar con preguntas), así que acá se
// ven solo con el video.
export default async function CapacitacionPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero <= 0) notFound();

  // Si es un borrador y quien mira no es admin, RLS no la devuelve: da "no encontrada".
  const capacitacion = await getCapacitacion(numero);
  if (!capacitacion) notFound();
  const serie = DATOS_SERIE[capacitacion.serie];
  const conPreguntas = serie.conCuestionario && capacitacion.preguntas.length > 0;
  const mejor = conPreguntas ? await getMejorIntento(numero, usuario.id) : null;

  return (
    <div className="max-w-3xl">
      <Link href={serie.ruta} className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        Volver a {serie.nombre}
      </Link>

      {!capacitacion.publicada && (
        <p role="status" className="aviso aviso-atencion mt-4">
          Borrador: solo la ven los administradores.{" "}
          <Link href={`/admin/capacitaciones/${capacitacion.id}`} className="font-semibold underline">
            Editar
          </Link>
        </p>
      )}

      <h2 className="mt-4 titulo">{capacitacion.titulo}</h2>
      {capacitacion.descripcion && (
        <p className="mt-2 max-w-[68ch] leading-relaxed whitespace-pre-wrap text-gris">{capacitacion.descripcion}</p>
      )}

      <div className="mt-6">
        <Video videoId={capacitacion.videoId} titulo={capacitacion.titulo} />
      </div>

      {serie.manual && (
        <div className="mt-6">
          <Complemento datos={serie.manual} boton="Abrir el manual" />
        </div>
      )}

      {conPreguntas && (
        <section className="mt-10" aria-labelledby="cuestionario">
          <h3 id="cuestionario" className="text-xl font-semibold text-oscuro">
            Preguntas de repaso
          </h3>
          <p className="mt-1 mb-5 max-w-[65ch] text-gris">
            Miralo primero y después respondé. El resultado queda registrado a tu nombre ({usuario.nombre}).
            {mejor && ` Tu mejor resultado hasta ahora: ${mejor.correctas} de ${mejor.total}.`}
          </p>
          <Cuestionario capacitacionId={capacitacion.id} preguntas={capacitacion.preguntas} />
        </section>
      )}

      {serie.cursoOficial && (
        <div className="mt-10">
          <Complemento datos={serie.cursoOficial} boton="Abrir el curso" />
        </div>
      )}
    </div>
  );
}
