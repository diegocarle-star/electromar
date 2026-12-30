import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { CancelarMiAviso } from "@/components/inasistencias/acciones-empleado";
import { certificadoPendiente, DetalleInasistencia } from "@/components/inasistencias/detalle";
import { SubirCertificado } from "@/components/inasistencias/subir-certificado";
import { getInasistencia } from "@/lib/inasistencias";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function MiInasistenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  // Solo si es suya: de otra persona, 404 (no se confirma que exista).
  const aviso = await getInasistencia(numero, { soloDe: usuario.id });
  if (!aviso) notFound();

  const pedido = certificadoPendiente(aviso);

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/mi-jornada/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {T.volverMias}
      </Link>
      <DetalleInasistencia inasistencia={aviso} comoAdmin={false}>
        {pedido && (
          <section aria-labelledby="ina-pedido" className="aviso aviso-atencion space-y-3">
            <h3 id="ina-pedido" className="subtitulo">
              {T.pedidoTitulo}
            </h3>
            <p>{T.pedidoDetalle}</p>
            <SubirCertificado id={aviso.id} quienSubeId={usuario.id} comoAdmin={false} etiqueta={T.subirCertificado} />
          </section>
        )}
        {!pedido && aviso.estado !== "cancelada" && (
          <section aria-label={T.agregarCertificado} className="panel">
            <SubirCertificado id={aviso.id} quienSubeId={usuario.id} comoAdmin={false} />
          </section>
        )}
        {aviso.estado === "avisada" && <CancelarMiAviso id={aviso.id} />}
      </DetalleInasistencia>
    </div>
  );
}
