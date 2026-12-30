import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { Ficha } from "@/components/vacaciones/ficha";
import { SelectorAnio } from "@/components/vacaciones/selector-anio";
import { hoyAR } from "@/lib/novedades/fechas";
import { getPersonaVacaciones } from "@/lib/vacaciones";
import { anioDeLaUrl, aniosElegibles } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

export const metadata: Metadata = { title: T.nombre };

export default async function FichaVacacionesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ anio?: string | string[] }>;
}) {
  const [admin, { id }, query] = await Promise.all([exigirAdmin(), params, searchParams]);
  const hoy = hoyAR();
  const anio = anioDeLaUrl(query.anio, hoy);
  // Un id sin forma válida o que no existe da null; si falla la lectura, undefined.
  const persona = await getPersonaVacaciones(id, anio).catch(() => undefined);
  if (persona === null) notFound();

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/vacaciones/personas" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverPersonas}
      </Link>
      {persona ? (
        <>
          <h2 className="titulo">{persona.nombre}</h2>
          <SelectorAnio accion={`/admin/vacaciones/personas/${persona.perfilId}`} anio={anio} anios={aniosElegibles(hoy)} />
          <Ficha persona={persona} anio={anio} adminId={admin.id} hoy={hoy} />
        </>
      ) : (
        <p role="alert" className="aviso aviso-error">
          {T.errorCarga}
        </p>
      )}
    </div>
  );
}
