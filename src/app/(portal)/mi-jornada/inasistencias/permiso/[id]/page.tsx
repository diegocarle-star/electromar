import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CancelarMiPermiso } from "@/components/permisos-horas/acciones-empleado";
import { DetallePermiso } from "@/components/permisos-horas/detalle";
import { SubirComprobante } from "@/components/permisos-horas/subir-comprobante";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { getPermiso } from "@/lib/permisos-horas";
import { comprobantePedidoPendiente, detallePedidoComprobante } from "@/lib/permisos-horas/formato";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import { puedeCancelarElDueno } from "@/lib/permisos-horas/validar";

export const metadata: Metadata = { title: T.tituloPestana };

export default async function MiPermisoPage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  // Solo si es suyo: de otra persona, 404 (no se confirma que exista).
  const permiso = await getPermiso(Number(id), { soloDe: usuario.id });
  if (!permiso) notFound();

  const pedido = comprobantePedidoPendiente(permiso);

  return (
    <div className="max-w-3xl space-y-4">
      <Link href="/mi-jornada/inasistencias" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TI.volverMias}
      </Link>
      <DetallePermiso permiso={permiso} comoAdmin={false}>
        {pedido && (
          <section aria-labelledby="perm-pedido" className="aviso aviso-atencion space-y-3">
            <h3 id="perm-pedido" className="subtitulo">
              {T.pedidoTitulo}
            </h3>
            <p>{detallePedidoComprobante(permiso.estado)}</p>
            <SubirComprobante id={permiso.id} quienSubeId={usuario.id} comoAdmin={false} etiqueta={T.subirComprobante} />
          </section>
        )}
        {!pedido && permiso.estado !== "cancelado" && (
          <section aria-label={T.agregarComprobante} className="panel">
            <SubirComprobante id={permiso.id} quienSubeId={usuario.id} comoAdmin={false} />
          </section>
        )}
        {puedeCancelarElDueno(permiso, new Date()) && <CancelarMiPermiso id={permiso.id} />}
      </DetallePermiso>
    </div>
  );
}
