import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { esSerie } from "@/lib/capacitaciones/series";
import { FormCapacitacion } from "@/components/capacitaciones/form-capacitacion";

export const metadata: Metadata = { title: "Nueva capacitación" };

export default async function NuevaCapacitacionPage({
  searchParams,
}: {
  searchParams: Promise<{ serie?: string }>;
}) {
  await exigirAdmin();
  // Desde cada apartado se llega con ?serie=<serie>: el formulario arranca con
  // ese apartado elegido (se puede cambiar igual).
  const { serie } = await searchParams;

  return (
    <div className="max-w-3xl">
      <Link
        href="/admin/capacitaciones"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        Volver a administrar capacitaciones
      </Link>
      <h2 className="mt-4 mb-8 titulo">
        Nueva capacitación
      </h2>
      <FormCapacitacion serieInicial={esSerie(serie) ? serie : "ia"} />
    </div>
  );
}
