// Panel personal arriba de "Mis tareas": los números de la persona, desde siempre.
// Mismo cálculo que el registro del admin, pero solo con las tareas propias.
import { resumenPersonal } from "@/lib/tareas/registro";
import type { TiemposTarea } from "@/lib/tareas/tiempo";
import { TEXTOS } from "@/lib/tareas/textos";

function Tarjeta({ titulo, valor, detalle, alerta = false }: { titulo: string; valor: number; detalle: string; alerta?: boolean }) {
  return (
    <div className={`rounded-medio border px-4 py-3 ${alerta ? "border-borde-error bg-tinte-rojo" : "border-linea-suave bg-superficie"}`}>
      <dt className={`text-sm font-semibold ${alerta ? "text-error" : "text-gris"}`}>{titulo}</dt>
      <dd className={`mt-1 text-3xl font-bold ${alerta ? "text-error" : "text-oscuro"}`}>{valor}</dd>
      <dd className={`mt-0.5 text-sm ${alerta ? "text-error" : "text-gris"}`}>{detalle}</dd>
    </div>
  );
}

// Se muestra siempre, aunque la persona no tenga tareas (todo en 0): así sabe que el
// panel existe y dónde va a ver sus números (pedido de Baltazar, 26/11/2026).
export function PanelPersonal({ tareas, ahora }: { tareas: TiemposTarea[]; ahora: Date }) {
  const r = resumenPersonal(tareas, ahora);

  return (
    <section aria-labelledby="panel-personal" className="mb-8">
      <h3 id="panel-personal" className="subtitulo">
        {TEXTOS.panelTitulo}
      </h3>
      <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tarjeta titulo={TEXTOS.panelHechas} valor={r.hechas.total} detalle={TEXTOS.panelDetalleHechas(r.hechas.aTiempo, r.hechas.tarde)} />
        <Tarjeta titulo={TEXTOS.panelEnEspera} valor={r.enEspera} detalle={TEXTOS.panelDetalleEnEspera} />
        <Tarjeta titulo={TEXTOS.panelPendientes} valor={r.pendientes} detalle={TEXTOS.panelDetallePendientes(r.porVencer)} />
        <Tarjeta
          titulo={TEXTOS.panelVencidas}
          valor={r.vencidas}
          detalle={TEXTOS.panelDetalleVencidas(r.vencidas, r.bloqueadasPorPlazo)}
          alerta={r.vencidas > 0}
        />
      </dl>
      <p className="mt-2 text-sm text-gris">{TEXTOS.panelNota}</p>
    </section>
  );
}
