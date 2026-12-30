import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { crearTareasAsignadas } from "@/app/(portal)/tareas/acciones";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { getPersonasAsignables, puedeAsignarTareas } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { paraInput } from "@/lib/tareas/tiempo";
import { FormNuevaTarea } from "@/components/tareas/form-nueva";

export const metadata: Metadata = { title: TEXTOS.nuevaTarea };

export default async function NuevaTareaAsignadaPage() {
  const usuario = await exigirUsuarioHabilitado();
  if (usuario.esAdmin) redirect("/admin/tareas/nueva");
  if (!(await puedeAsignarTareas(usuario))) redirect("/tareas");

  // Solo las de su lista y activas: las que quedaron fuera de la lista (o
  // inactivas) vienen en la RPC por sus tareas viejas, pero no se les asigna.
  // La base lo vuelve a controlar.
  const personas = (await getPersonasAsignables()).filter((p) => p.asignable && p.activo);

  return (
    <div className="max-w-3xl">
      <Link href="/tareas/asignadas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverAsignadas}
      </Link>
      <h2 className="titulo mt-4">{TEXTOS.nuevaTarea}</h2>
      <section className="panel mt-6" aria-label={TEXTOS.nuevaTarea}>
        {personas.length === 0 ? (
          <p className="aviso">{TEXTOS.sinPersonasAsignables}</p>
        ) : (
          <FormNuevaTarea personas={personas} minimo={paraInput(new Date())} accion={crearTareasAsignadas} volverA="/tareas/asignadas" />
        )}
      </section>
    </div>
  );
}
