import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { FormAviso } from "@/components/inasistencias/form-aviso";
import { getPersonasParaCargar } from "@/lib/inasistencias";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { hoyAR } from "@/lib/novedades/fechas";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function CargarInasistenciaPage() {
  const admin = await exigirAdmin();
  const personas = await getPersonasParaCargar(admin.id);

  return (
    <div className="space-y-4">
      <Link href="/admin/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverAdmin}
      </Link>
      <h2 className="titulo">{T.tituloNueva}</h2>
      <p className="bajada">{T.bajadaNueva}</p>
      {personas.length === 0 ? (
        <p className="aviso max-w-2xl">{T.sinPersonas}</p>
      ) : (
        <>
          <p className="text-sm text-gris">{T.paraTuAviso}</p>
          <FormAviso quienSubeId={admin.id} hoy={hoyAR()} personas={personas} />
        </>
      )}
    </div>
  );
}
