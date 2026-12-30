import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchivosDelMedico } from "@/components/autorizaciones/archivos-del-medico";
import { DatosAfiliadoMedico } from "@/components/autorizaciones/datos-afiliado-medico";
import { DecidirFormulario } from "@/components/autorizaciones/decidir-formulario";
import { MedicamentosComparados } from "@/components/autorizaciones/medicamentos-comparados";
import { EtiquetaSolicitud } from "@/components/coberturas/formularios/etiqueta-solicitud";
import { exigirMedicoCoberturas } from "@/lib/auth";
import { getDetalleFormulario } from "@/lib/coberturas/autorizaciones-lectura";
import { esIdSolicitud, hrefBandeja } from "@/lib/coberturas/formularios/bandeja";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import { vencimientoFormulario } from "@/lib/coberturas/cronicidad";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";
import { hoyAR } from "@/lib/novedades/fechas";

// Título fijo (nunca generateMetadata): abrir el detalle anota un acceso y
// no debe repetirse por el título. Tampoco lleva nombres ni datos de salud.
export const metadata: Metadata = { title: T.nombre, referrer: "no-referrer" };

export default async function DetalleAutorizacionPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirMedicoCoberturas();
  const { id } = await params;
  if (!esIdSolicitud(id)) notFound();
  const lectura = await getDetalleFormulario(Number(id));

  const volver = (
    <Link href={hrefBandeja("pendientes")} prefetch={false} className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
      ← {T.volverALista}
    </Link>
  );
  if (lectura.tipo !== "ok") {
    return (
      <div className="max-w-3xl space-y-4">
        {volver}
        <p role={lectura.tipo === "error" ? "alert" : "status"} className={`aviso ${lectura.tipo === "error" ? "aviso-error" : "aviso-atencion"}`}>
          {lectura.tipo === "error" ? T.errorDetalle : T.noDisponible}
        </p>
      </div>
    );
  }

  const { detalle } = lectura;
  const { solicitud: s } = detalle;
  const decidido = s.estado !== "pendiente";
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        {volver}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h2 className="titulo">{T.nombre}</h2>
          <EtiquetaSolicitud estado={s.estado} />
        </div>
        <p className="aviso aviso-atencion mt-3">{T.privacidad}</p>
        <p className="mt-2 text-sm text-gris">{T.cargadoPor(s.cargado_por, formatoFechaHoraAR(s.cargado_en))}</p>
      </div>
      <DatosAfiliadoMedico detalle={detalle} />
      <MedicamentosComparados medicamentos={detalle.medicamentos} anterior={detalle.medicacion_anterior} />
      <ArchivosDelMedico archivos={detalle.archivos} />
      {decidido && s.decidido_por && s.decidido_en && (
        <section className="panel text-sm">
          <p className="font-semibold">{T.decididoPor(s.estado === "autorizado", s.decidido_por, formatoFechaHoraAR(s.decidido_en))}</p>
          {s.motivo_rechazo && (
            <p className="mt-1 [overflow-wrap:anywhere]">
              <span className="font-semibold">{T.motivoDelRechazo}:</span> {s.motivo_rechazo}
            </p>
          )}
        </section>
      )}
      {!decidido && s.propia && <p className="aviso aviso-atencion">{T.esPropia}</p>}
      {!decidido && !s.propia && <DecidirFormulario solicitudId={s.id} vence={vencimientoFormulario(hoyAR())} />}
    </div>
  );
}
