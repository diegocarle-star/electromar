import Link from "next/link";
import { Icono } from "@/components/marco/icono";
import { accionesPosibles } from "@/lib/avisos-directos/estado";
import { momentoDelEstado } from "@/lib/avisos-directos/pantalla";
import { NOMBRE_EVENTO_AVISO, NOMBRE_TEMA, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { AvisoDetalle } from "@/lib/avisos-directos/tipos";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";
import { AccionesAviso } from "./acciones-aviso";
import { ArchivosAviso } from "./archivos-aviso";
import { Conversacion } from "./conversacion";
import { ChipEstadoAviso } from "./estado-chip";
import { MarcarLeido } from "./marcar-leido";
import { ChipTipo } from "./tipo-aviso";

// El aviso completo. Todo se leyó en el servidor con la sesión de quien mira.
export function DetalleAviso({ aviso: a, quienSubeId }: { aviso: AvisoDetalle; quienSubeId: string }) {
  const posibles = accionesPosibles(a, a.miRol);
  return (
    <article className="panel avd-hoja" aria-labelledby="avd-titulo-aviso">
      <MarcarLeido id={a.id} novedadEn={a.novedadEn} />
      <Link href="/avisos-directos" scroll={false} className="boton-sec avd-volver min-h-11 w-fit">
        <Icono nombre="atras" className="h-[18px] w-[18px]" />
        {T.volver}
      </Link>

      <div>
        <p className="flex flex-wrap items-center gap-2 text-sm text-gris">
          <ChipTipo tipo={a.tipo} />
          <ChipEstadoAviso estado={a.estado} pideDecision={a.pideDecision} vistoEn={a.vistoEn} />
          <span>{fechaHoraLargaAR(momentoDelEstado(a))}</span>
        </p>
        <h2 id="avd-titulo-aviso" tabIndex={-1} className="avd-hoja-titulo mt-3">
          {a.titulo}
        </h2>
        <p className="mt-1.5 text-sm text-gris [overflow-wrap:anywhere]">
          {T.de(a.remitenteNombre)} · {T.a(a.destinatarioNombre)} · {NOMBRE_TEMA[a.tema]} · {fechaHoraLargaAR(a.creadoEn)}
        </p>
        <p className="text-sm text-gris">
          {T.rotuloVisto}: {a.vistoEn ? fechaHoraLargaAR(a.vistoEn) : T.sinVer}
        </p>
      </div>

      <p className="max-w-[62ch] whitespace-pre-wrap [overflow-wrap:anywhere]">{a.detalle}</p>
      {a.motivo && (
        <div className={`aviso ${a.estado === "rechazado" ? "border-borde-error bg-tinte-rojo" : ""}`}>
          <p className="text-sm font-semibold">{a.estado === "anulado" ? T.motivoAnulacion : T.motivoRechazo}</p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.motivo}</p>
        </div>
      )}
      {a.archivos.length > 0 && (
        <section aria-labelledby="avd-archivos">
          <h3 id="avd-archivos" className="text-sm font-semibold">
            {T.archivosDelAviso}
          </h3>
          <ArchivosAviso archivos={a.archivos} />
        </section>
      )}

      <AccionesAviso id={a.id} tipo={a.tipo} remitenteNombre={a.remitenteNombre} posibles={posibles} />

      <Conversacion id={a.id} quienSubeId={quienSubeId} mensajes={a.mensajes} puedeResponder={posibles.responder} />

      <details className="avd-historial">
        <summary>{T.historial}</summary>
        <ol className="mt-1 space-y-2 text-sm">
          {a.eventos.map((e) => (
            <li key={e.id}>
              <span className="font-semibold">{NOMBRE_EVENTO_AVISO[e.tipo]}</span>
              <span className="text-gris">
                {" "}
                · {e.autorNombre} · {fechaHoraLargaAR(e.creadoEn)}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
