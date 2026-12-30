import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { AccionesAdminHoraExtra } from "@/components/horas-extra/acciones-admin";
import { ChatHoraExtra } from "@/components/horas-extra/chat";
import { DetalleHoraExtraVista } from "@/components/horas-extra/detalle";
import { MarcarHoraExtraLeida } from "@/components/horas-extra/marcar-leida";
import { getFeriadosFechas, getHoraExtraDetalle, getMensajesHoraExtra } from "@/lib/horas-extra";
import { tieneMensajeNuevoHoraExtra } from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";

export const metadata: Metadata = { title: "Horas extra · Administración" };

export default async function AdminHoraExtraDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const [usuario, { id }] = await Promise.all([exigirAdmin(), params]);
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero <= 0) notFound();

  const [detalle, mensajes, feriados] = await Promise.all([
    getHoraExtraDetalle(numero),
    getMensajesHoraExtra(numero),
    getFeriadosFechas(),
  ]);
  if (!detalle) notFound();

  const esPropia = detalle.horaExtra.perfilId === usuario.id;
  const lado = esPropia ? "empleado" : "admin";
  const sinLeer = tieneMensajeNuevoHoraExtra(detalle.horaExtra, esPropia ? "usuario" : "admin");

  return (
    <div className="max-w-3xl">
      <Link
        href="/admin/horas-extra"
        className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
      >
        {TEXTOS_HORAS_EXTRA.volverAdmin}
      </Link>
      <div className="mt-4">
        <DetalleHoraExtraVista
          detalle={detalle}
          feriados={feriados}
          mostrarAutor
          conversacion={
            <ChatHoraExtra
              horaExtra={detalle.horaExtra}
              mensajes={mensajes}
              lado={lado}
              yoId={usuario.id}
              esAdmin={usuario.esAdmin}
            />
          }
        >
          <AccionesAdminHoraExtra
            id={detalle.horaExtra.id}
            estado={detalle.horaExtra.estado}
            esPropia={esPropia}
          />
        </DetalleHoraExtraVista>
        <MarcarHoraExtraLeida
          horaExtraId={detalle.horaExtra.id}
          sinLeer={sinLeer}
          modo={esPropia ? "usuario" : "admin"}
        />
      </div>
    </div>
  );
}
