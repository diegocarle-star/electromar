import type { Metadata } from "next";
import Link from "next/link";
import { FormPermiso } from "@/components/permisos-horas/form-permiso";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { hoyAR } from "@/lib/novedades/fechas";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function NuevoPermisoPage() {
  const usuario = await exigirUsuarioHabilitado();
  return (
    <div className="space-y-4">
      <Link href="/mi-jornada/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TI.volverMias}
      </Link>
      <h2 className="titulo">{T.nuevoPedido}</h2>
      <p className="bajada">{T.ayuda}</p>
      <FormPermiso quienSubeId={usuario.id} hoy={hoyAR()} />
    </div>
  );
}
