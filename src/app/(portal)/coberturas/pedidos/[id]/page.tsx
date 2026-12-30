import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccionesEstadoPedido } from "@/components/coberturas/pedidos/acciones-estado-pedido";
import { EtiquetaPedido } from "@/components/coberturas/pedidos/etiqueta-pedido";
import { FormDispensa } from "@/components/coberturas/pedidos/form-dispensa";
import { FormSeguimiento } from "@/components/coberturas/pedidos/form-seguimiento";
import { HistorialEventos } from "@/components/coberturas/pedidos/historial-eventos";
import { ResumenPedido } from "@/components/coberturas/pedidos/resumen-pedido";
import { SeccionAdjudicacion } from "@/components/coberturas/pedidos/seccion-adjudicacion";
import { SeccionAdjuntosPedido } from "@/components/coberturas/pedidos/seccion-adjuntos-pedido";
import { SeccionCotizaciones } from "@/components/coberturas/pedidos/seccion-cotizaciones";
import { exigirCoberturas } from "@/lib/auth";
import { getDetallePedido, type DetallePedido } from "@/lib/coberturas-pedidos";
import { esEstadoTerminal, esPedidoSoloLectura } from "@/lib/coberturas/estados";
import { fechaCorta } from "@/lib/coberturas/formato";
import { estaIaConfigurada } from "@/lib/coberturas/ia/gemini";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { TEXTOS } from "@/lib/coberturas/textos";

// Sin datos del afiliado en el título de la pestaña (datos de salud).
export const metadata: Metadata = { title: TEXTOS_PEDIDOS.tituloDetalle };

export default async function DetallePedidoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirCoberturas();
  const { id: texto } = await params;
  if (!/^[1-9]\d{0,15}$/.test(texto)) notFound();

  let detalle: DetallePedido | null = null;
  try {
    detalle = await getDetallePedido(Number(texto));
  } catch (e) {
    console.error("detalle pedido:", e instanceof Error ? e.message : "error");
    return (
      <p role="alert" className="aviso aviso-error max-w-4xl">
        {TEXTOS.errorCarga}
      </p>
    );
  }
  if (!detalle) notFound();

  const { pedido, afiliado, items, cotizaciones, adjuntos, eventos, droguerias, hoy } = detalle;
  const soloLectura = esPedidoSoloLectura({ estado: pedido.estado, importado: pedido.importado });
  const enCurso = !esEstadoTerminal(pedido.estado);
  const iaHabilitada = estaIaConfigurada();
  const cotizacionesAdjudicadas = [pedido.cotizacionAdjudicadaId, ...items.map((i) => i.cotizacionAdjudicadaId)].filter(
    (id) => id !== null,
  );

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/coberturas/pedidos" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          ← {TEXTOS_PEDIDOS.volverAPedidos}
        </Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="titulo">Pedido #{pedido.numero}</h2>
            <EtiquetaPedido estado={pedido.estado} />
            {pedido.importado && <span className="etiqueta-nuevo border border-linea">Histórico</span>}
          </div>
          <Link href={`/coberturas/pedidos/nuevo?afiliado=${afiliado.id}`} className="boton-sec">
            {TEXTOS_PEDIDOS.nuevoPedido}
          </Link>
        </div>

        <p className="aviso aviso-atencion mt-3 max-w-[62ch]">{TEXTOS.privacidad}</p>
        {afiliado.esConfidencial && <p className="aviso mt-3">{TEXTOS_PEDIDOS.confidencialCodigoAviso}</p>}
        {soloLectura && <p className="aviso aviso-atencion mt-3">{TEXTOS_PEDIDOS.soloLecturaImportado}</p>}
        {enCurso && afiliado.alertaCronicidadVencida && (
          <p className="aviso aviso-atencion mt-3">{TEXTOS_PEDIDOS.alertaCronicidadVencida}</p>
        )}
        {enCurso && afiliado.alertaDispensaReciente && afiliado.ultimaDispensaFecha && (
          <p className="aviso aviso-atencion mt-3">
            {TEXTOS_PEDIDOS.alertaDispensaReciente(fechaCorta(afiliado.ultimaDispensaFecha))}
          </p>
        )}
        {pedido.estado === "anulado" && pedido.motivoAnulacion && (
          <p className="aviso aviso-error mt-3">
            Motivo de anulación: {pedido.motivoAnulacion}
          </p>
        )}
      </div>

      <ResumenPedido detalle={detalle} />

      <AccionesEstadoPedido
        pedidoId={pedido.id}
        estadoActual={pedido.estado}
        soloLectura={soloLectura}
        hoy={hoy}
      />

      <SeccionCotizaciones
        pedidoId={pedido.id}
        estadoPedido={pedido.estado}
        exigeMarca={pedido.exigeMarca}
        precioGuia={pedido.precioGuia}
        cotizacionesAdjudicadas={cotizacionesAdjudicadas}
        montoSinCotizacionUnica={pedido.acuerdoMedico || pedido.adjudicacionRepartida ? pedido.montoAdjudicado : null}
        acuerdoMedico={pedido.acuerdoMedico}
        soloLectura={soloLectura}
        items={items}
        cotizaciones={cotizaciones}
        adjuntos={adjuntos}
        droguerias={droguerias}
        iaHabilitada={iaHabilitada}
      />

      <SeccionAdjuntosPedido
        pedidoId={pedido.id}
        estadoPedido={pedido.estado}
        soloLectura={soloLectura}
        adjuntos={adjuntos}
        cotizaciones={cotizaciones}
      />

      <SeccionAdjudicacion
        pedidoId={pedido.id}
        estadoPedido={pedido.estado}
        exigeMarca={pedido.exigeMarca}
        soloLectura={soloLectura}
        items={items}
        cotizaciones={cotizaciones}
        autorizadoPorInicial={pedido.autorizadoPorTexto}
        hoy={hoy}
      />

      <FormDispensa
        pedidoId={pedido.id}
        estadoPedido={pedido.estado}
        soloLectura={soloLectura}
        lugarInicial={pedido.lugarEntrega}
        observacionesIniciales={pedido.observaciones}
        hoy={hoy}
      />

      <FormSeguimiento
        pedidoId={pedido.id}
        estadoPedido={pedido.estado}
        soloLectura={soloLectura}
        informadoInicial={pedido.informadoCoberturas}
        facturaInicial={pedido.facturaRecibida}
        surEstadoInicial={pedido.surEstado}
        lugarInicial={pedido.lugarEntrega}
        autorizadoPorInicial={pedido.autorizadoPorTexto}
        observacionesIniciales={pedido.observaciones}
        items={items}
      />

      <HistorialEventos eventos={eventos} />
    </div>
  );
}
