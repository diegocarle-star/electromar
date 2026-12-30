import type { Metadata } from "next";
import Link from "next/link";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { FormAviso } from "@/components/inasistencias/form-aviso";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import { hoyAR } from "@/lib/novedades/fechas";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function NuevaInasistenciaPage() {
  const usuario = await exigirUsuarioHabilitado();
  return (
    <div className="space-y-4">
      <Link href="/mi-jornada/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverMias}
      </Link>
      <h2 className="titulo">{T.nuevoAviso}</h2>
      <FormAviso quienSubeId={usuario.id} hoy={hoyAR()} />
    </div>
  );
}
