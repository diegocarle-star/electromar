import { rangoTexto } from "@/components/inasistencias/formato";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";
import { diasTexto } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { PedidoVacaciones } from "@/lib/vacaciones/tipos";
import { ChipEstadoPedido } from "./estado-chip";

// Un pedido. `conNombre` en las listas de administración; las acciones van como
// `children`.
export function TarjetaPedido({
  pedido: p,
  conNombre = false,
  children,
}: {
  pedido: PedidoVacaciones;
  conNombre?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <article className="panel space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {conNombre && <h3 className="subtitulo">{p.perfilNombre}</h3>}
          <p className="font-semibold text-oscuro">{rangoTexto(p.desde, p.hasta)}</p>
          <p className="text-gris">
            {diasTexto(p.dias)} · {T.periodo(p.anio)}
          </p>
        </div>
        <ChipEstadoPedido estado={p.estado} />
      </div>
      {p.observaciones && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{T.observacion(p.observaciones)}</p>}
      {p.cargadoPorOtro && <p className="text-gris">{T.cargadaPor(p.cargadoPorNombre)}</p>}
      {p.resueltoPorNombre && (
        <p className="text-gris">{T.resueltaPor(p.resueltoPorNombre, p.resueltoEn ? fechaHoraLargaAR(p.resueltoEn) : "")}</p>
      )}
      {p.motivoResolucion && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{T.motivo(p.motivoResolucion)}</p>}
      {children}
    </article>
  );
}
