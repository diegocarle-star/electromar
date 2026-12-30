import type { DetalleHoraExtra } from "@/lib/horas-extra";
import { formatoDuracionMin, formatoHoraCorta, tipoDiaFecha } from "@/lib/horas-extra/calculos";
import { EVENTO_ETIQUETA } from "@/lib/horas-extra/textos";
import { fechaCorta } from "@/lib/novedades/fechas";
import { fechaHoraAR } from "@/lib/tareas/tiempo";
import { ChipCruzaMedianoche, ChipEstadoHoraExtra, ChipRetroactiva } from "./estado-chip";

export function DetalleHoraExtraVista({
  detalle,
  feriados,
  mostrarAutor = false,
  children,
  conversacion,
}: {
  detalle: DetalleHoraExtra;
  feriados: ReadonlySet<string>;
  mostrarAutor?: boolean;
  children?: React.ReactNode;
  conversacion: React.ReactNode;
}) {
  const { horaExtra: he, eventos } = detalle;
  const tipoDia = tipoDiaFecha(he.fecha, feriados) === "finde_feriado" ? "Fin de semana / Feriado" : "Día hábil";

  return (
    <div className="space-y-6">
      <section className="panel space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="titulo">
              {mostrarAutor && he.autorNombre ? `${he.autorNombre} · ` : ""}
              {fechaCorta(he.fecha)} ({formatoHoraCorta(he.horaDesde)} a {formatoHoraCorta(he.horaHasta)})
            </h2>
            <p className="mt-1 text-sm text-gris">
              Pedido #{he.id} · {tipoDia} · Duración: <strong className="text-oscuro">{formatoDuracionMin(he.duracionMin)}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ChipEstadoHoraExtra estado={he.estado} />
            {he.retroactiva && <ChipRetroactiva />}
            {he.cruzaMedianoche && <ChipCruzaMedianoche />}
          </div>
        </div>

        <dl className="grid gap-4 border-t border-linea-suave pt-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-gris">Tarea / motivo</dt>
            <dd className="mt-1 whitespace-pre-wrap text-tinta">{he.tarea}</dd>
          </div>

          {he.solicitadoPor && (
            <div>
              <dt className="text-xs font-semibold text-gris">Quién lo solicitó</dt>
              <dd className="mt-1 text-tinta">{he.solicitadoPor}</dd>
            </div>
          )}

          {he.observaciones && (
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-gris">Observaciones</dt>
              <dd className="mt-1 whitespace-pre-wrap text-tinta">{he.observaciones}</dd>
            </div>
          )}

          {he.resueltoEn && (
            <div className="sm:col-span-2 rounded-medio border border-linea-suave bg-superficie-2 p-3.5">
              <dt className="text-xs font-semibold text-gris">
                {he.estado === "rechazada" ? "Rechazado" : "Aprobado"} por {he.resueltoPorNombre ?? "Administración"} el{" "}
                {fechaHoraAR(he.resueltoEn)}
              </dt>
              {he.motivoResolucion && <dd className="mt-1 whitespace-pre-wrap text-sm text-tinta">{he.motivoResolucion}</dd>}
            </div>
          )}

          {he.rendicionTexto && (
            <div className="sm:col-span-2 rounded-medio border border-borde-ok bg-tinte-ok p-3.5">
              <dt className="text-xs font-semibold text-ok">
                {he.rendidaEn ? `Lo realizado (asentado el ${fechaHoraAR(he.rendidaEn)})` : "Borrador de lo realizado (rendición reabierta)"}
              </dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm text-tinta">{he.rendicionTexto}</dd>
            </div>
          )}

          {he.estado === "anulada" && he.motivoAnulacion && (
            <div className="sm:col-span-2 rounded-medio border border-borde-error bg-tinte-rojo p-3.5">
              <dt className="text-xs font-semibold text-error">
                Anulado por {he.anuladaPorNombre ?? "Administración"} {he.anuladaEn ? `el ${fechaHoraAR(he.anuladaEn)}` : ""}
              </dt>
              <dd className="mt-1 whitespace-pre-wrap text-sm text-tinta">{he.motivoAnulacion}</dd>
            </div>
          )}
        </dl>

        {children && <div className="border-t border-linea-suave pt-4">{children}</div>}
      </section>

      {conversacion}

      <section className="panel">
        <h3 className="subtitulo">Historial</h3>
        <ol className="mt-4 space-y-3">
          {eventos.map((ev) => (
            <li key={ev.id} className="border-b border-linea-suave pb-3 text-sm last:border-0 last:pb-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-oscuro">
                  {EVENTO_ETIQUETA[ev.tipo]}
                  {ev.autorNombre ? ` · ${ev.autorNombre}` : ""}
                </span>
                <span className="text-xs text-gris">{fechaHoraAR(ev.creadoEn)}</span>
              </div>
              {ev.motivo && <p className="mt-1 whitespace-pre-wrap text-tinta">{ev.motivo}</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
