import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { AccionesAdminInasistencia } from "@/components/inasistencias/acciones-admin";
import { certificadoPendiente, DetalleInasistencia } from "@/components/inasistencias/detalle";
import { SubirCertificado } from "@/components/inasistencias/subir-certificado";
import { getInasistencia } from "@/lib/inasistencias";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function InasistenciaAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const [admin, { id }] = await Promise.all([exigirAdmin(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  const aviso = await getInasistencia(numero);
  if (!aviso) notFound();

  const esPropia = aviso.perfilId === admin.id;
  // También si ya hay archivos (puede venir ilegible): mientras no haya un pedido
  // sin atender y el aviso no esté cancelado ni sea el propio.
  const puedePedir = !esPropia && aviso.estado !== "cancelada" && !certificadoPendiente(aviso);

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/admin/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverAdmin}
      </Link>
      <DetalleInasistencia inasistencia={aviso} comoAdmin>
        <AccionesAdminInasistencia id={aviso.id} estado={aviso.estado} esPropia={esPropia} puedePedir={puedePedir} />
        {aviso.estado !== "cancelada" && (
          <section aria-label={T.agregarCertificado}>
            <SubirCertificado id={aviso.id} quienSubeId={admin.id} comoAdmin colapsable />
          </section>
        )}
      </DetalleInasistencia>
    </div>
  );
}
