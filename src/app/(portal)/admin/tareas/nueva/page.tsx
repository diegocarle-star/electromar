import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getPersonas } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { paraInput } from "@/lib/tareas/tiempo";
import { FormNuevaTarea } from "@/components/tareas/form-nueva";

export const metadata: Metadata = { title: TEXTOS.nuevaTarea };

export default async function NuevaTareaPage() {
  await exigirAdmin();
  // Solo se les asigna a personas activas (la base lo vuelve a controlar).
  const personas = (await getPersonas()).filter((p) => p.activo);

  return (
    <div className="max-w-3xl">
      <Link href="/admin/tareas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.volverAdmin}
      </Link>
      <h2 className="titulo mt-4">{TEXTOS.nuevaTarea}</h2>
      <section className="panel mt-6" aria-label={TEXTOS.nuevaTarea}>
        <FormNuevaTarea personas={personas} minimo={paraInput(new Date())} />
      </section>
    </div>
  );
}
