import type { DetalleTarea, EventoTarea } from "@/lib/tareas";
import { nombreEmpresa, TEXTOS } from "@/lib/tareas/textos";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";
import { EtiquetasTarea, textoRetraso } from "@/components/tareas/etiquetas";

// Detalle de una tarea (lo usan el empleado y los admins). Las acciones van
// aparte (`children`), según quién mira.
export function DetalleTareaVista({
  detalle,
  ahora,
  conversacion,
  children,
}: {
  detalle: DetalleTarea;
  ahora: Date;
  conversacion?: React.ReactNode; // el chat de la tarea (ChatTarea), entre los datos y el historial
  children?: React.ReactNode;
}) {
  const { tarea, eventos } = detalle;
  const retraso = textoRetraso(tarea);

  return (
    <div className="space-y-6">
      <section className="panel" aria-labelledby="titulo-tarea">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="titulo-tarea" className="titulo">
            {tarea.titulo}
          </h2>
          <EtiquetasTarea tarea={tarea} ahora={ahora} />
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <Dato titulo={tarea.habilitadaHasta ? TEXTOS.fechaLimiteOriginal : TEXTOS.fechaLimite}>
            {fechaHoraLargaAR(tarea.venceEn)}
            {retraso && <span className="block text-gris">{retraso}</span>}
          </Dato>
          {tarea.habilitadaHasta && <Dato titulo={TEXTOS.nuevaFechaLimite}>{fechaHoraLargaAR(tarea.habilitadaHasta)}</Dato>}
          <Dato titulo={TEXTOS.asignadaA}>{tarea.asignadoNombre}</Dato>
          <Dato titulo={TEXTOS.empresa}>
            <span className={tarea.empresa ? "" : "text-gris"}>{nombreEmpresa(tarea.empresa)}</span>
          </Dato>
          <Dato titulo={TEXTOS.creadaPor}>
            {tarea.creadoPorNombre ?? "—"}
            <span className="block text-gris">{fechaHoraLargaAR(tarea.creadoEn)}</span>
          </Dato>
          {tarea.completadaEn && <Dato titulo={TEXTOS.completadaCuando}>{fechaHoraLargaAR(tarea.completadaEn)}</Dato>}
        </dl>

        {tarea.descripcion && (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-oscuro">{TEXTOS.descripcion}</h3>
            <p className="mt-1 whitespace-pre-line text-tinta [overflow-wrap:anywhere]">{tarea.descripcion}</p>
          </div>
        )}

        {tarea.estado === "bloqueada" && tarea.motivoBloqueo && (
          <p className="aviso mt-5 [overflow-wrap:anywhere]">
            <span className="font-semibold">{TEXTOS.motivoBloqueo}:</span> {tarea.motivoBloqueo}
          </p>
        )}
        {tarea.estado === "anulada" && tarea.motivoAnulacion && (
          <p className="aviso mt-5 [overflow-wrap:anywhere]">
            <span className="font-semibold">{TEXTOS.motivoAnulacion}:</span> {tarea.motivoAnulacion}
          </p>
        )}

        {children && <div className="mt-6 border-t border-linea-suave pt-5">{children}</div>}
      </section>

      {conversacion}

      <section className="panel" aria-labelledby="titulo-historial">
        <h3 id="titulo-historial" className="subtitulo">
          {TEXTOS.historial}
        </h3>
        <Historial eventos={eventos} />
      </section>
    </div>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-semibold text-gris">{titulo}</dt>
      <dd className="mt-0.5 text-tinta">{children}</dd>
    </div>
  );
}

function Historial({ eventos }: { eventos: EventoTarea[] }) {
  return (
    <ol className="mt-4 space-y-4">
      {eventos.map((e) => (
        <li key={e.id} className="flex gap-3">
          <span className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-bordo" aria-hidden="true" />
          <div className="min-w-0 text-sm">
            <p>
              <span className="font-semibold text-oscuro">{TEXTOS.evento[e.tipo] ?? e.tipo}</span>{" "}
              <span className="text-gris">
                {e.autorNombre ? `${TEXTOS.por(e.autorNombre)} · ` : ""}
                <time dateTime={e.creadoEn}>{fechaHoraLargaAR(e.creadoEn)}</time>
              </span>
            </p>
            {(e.tipo === "plazo_cambiado" || e.tipo === "habilitada") && e.venceAntes && e.venceDespues && (
              <p className="text-tinta">{TEXTOS.plazoDeA(fechaHoraLargaAR(e.venceAntes), fechaHoraLargaAR(e.venceDespues))}</p>
            )}
            {e.tipo === "empresa_cambiada" && (
              <p className="text-tinta">{TEXTOS.empresaDeA(nombreEmpresa(e.empresaAntes), nombreEmpresa(e.empresaDespues))}</p>
            )}
            {e.tipo === "creada" && e.venceDespues && <p className="text-tinta">{TEXTOS.plazoInicial(fechaHoraLargaAR(e.venceDespues))}</p>}
            {e.motivo && <p className="text-tinta [overflow-wrap:anywhere]">{e.motivo}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
