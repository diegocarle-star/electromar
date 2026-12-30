import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuarioHabilitado } from "@/lib/auth";
import { AccionesUsuarioHoraExtra } from "@/components/horas-extra/acciones-usuario";
import { ChatHoraExtra } from "@/components/horas-extra/chat";
import { DetalleHoraExtraVista } from "@/components/horas-extra/detalle";
import { MarcarHoraExtraLeida } from "@/components/horas-extra/marcar-leida";
import { getFeriadosFechas, getHoraExtraDetalle, getMensajesHoraExtra } from "@/lib/horas-extra";
import { tieneMensajeNuevoHoraExtra } from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";

export const metadata: Metadata = { title: "Pedido de horas extra" };

export default async function MiHoraExtraDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirUsuarioHabilitado(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  const [detalle, mensajes, feriados] = await Promise.all([
    getHoraExtraDetalle(numero, { soloDe: usuario.id }),
    getMensajesHoraExtra(numero),
    getFeriadosFechas(),
  ]);
  if (!detalle) notFound();

  const sinLeer = tieneMensajeNuevoHoraExtra(detalle.horaExtra, "usuario");

  return (
    <div className="max-w-3xl">
      <Link
        href="/mi-jornada/horas-extra"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        {TEXTOS_HORAS_EXTRA.volverMias}
      </Link>
      <div className="mt-4">
        <DetalleHoraExtraVista
          detalle={detalle}
          feriados={feriados}
          conversacion={
            <ChatHoraExtra
              horaExtra={detalle.horaExtra}
              mensajes={mensajes}
              lado="empleado"
              yoId={usuario.id}
              esAdmin={usuario.esAdmin}
            />
          }
        >
          <AccionesUsuarioHoraExtra
            id={detalle.horaExtra.id}
            estado={detalle.horaExtra.estado}
            rendicionInicial={detalle.horaExtra.rendicionTexto}
          />
        </DetalleHoraExtraVista>
        <MarcarHoraExtraLeida horaExtraId={detalle.horaExtra.id} sinLeer={sinLeer} modo="usuario" />
      </div>
    </div>
  );
}
