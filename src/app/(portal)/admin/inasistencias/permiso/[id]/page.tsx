import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccionesAdminPermiso } from "@/components/permisos-horas/acciones-admin";
import { DetallePermiso } from "@/components/permisos-horas/detalle";
import { SubirComprobante } from "@/components/permisos-horas/subir-comprobante";
import { exigirAdmin } from "@/lib/auth";
import { TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { getPermiso } from "@/lib/permisos-horas";
import { accionesDelAdmin } from "@/lib/permisos-horas/formato";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function PermisoAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const [admin, { id }] = await Promise.all([exigirAdmin(), params]);
  const permiso = await getPermiso(Number(id));
  if (!permiso) notFound();

  const esPropio = permiso.perfilId === admin.id;

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TI.volverAdmin}
      </Link>
      <DetallePermiso permiso={permiso} comoAdmin>
        <AccionesAdminPermiso
          id={permiso.id}
          estado={permiso.estado}
          esPropio={esPropio}
          acciones={accionesDelAdmin(permiso, esPropio, new Date())}
        />
        {permiso.estado !== "cancelado" && (
          <section aria-label={T.agregarComprobante}>
            <SubirComprobante id={permiso.id} quienSubeId={admin.id} comoAdmin colapsable />
          </section>
        )}
      </DetallePermiso>
    </div>
  );
}
