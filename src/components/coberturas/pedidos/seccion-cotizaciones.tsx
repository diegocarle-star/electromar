"use client";

import { useState } from "react";
import { AsistenteCotizacionIa } from "@/components/coberturas/pedidos/asistente-cotizacion-ia";
import { TablaCotizaciones } from "@/components/coberturas/pedidos/tabla-cotizaciones";
import { FormCotizacion } from "@/components/coberturas/pedidos/form-cotizacion";
import type { Catalogo } from "@/lib/coberturas";
import type { AdjuntoPedidoDetalle, CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import { ahorroContraGuia, ahorroDelAcuerdo, compararCotizaciones } from "@/lib/coberturas/compulsa";
import { puedeAdjudicar, puedeCotizar, type EstadoPedido } from "@/lib/coberturas/estados";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import type { CotizacionExtraidaIa } from "@/lib/coberturas/ia/tipos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";

export function SeccionCotizaciones({
  pedidoId,
  estadoPedido,
  exigeMarca,
  precioGuia,
  cotizacionesAdjudicadas,
  montoSinCotizacionUnica,
  acuerdoMedico,
  soloLectura,
  items,
  cotizaciones,
  adjuntos,
  droguerias,
  iaHabilitada,
}: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  exigeMarca: boolean;
  precioGuia: number | null;
  // Una sola, o una por medicamento si el pedido se repartió entre droguerías.
  cotizacionesAdjudicadas: number[];
  // Lo que se paga cuando no es el importe de una cotización (acuerdo o repartido).
  montoSinCotizacionUnica: number | null;
  acuerdoMedico: boolean;
  soloLectura: boolean;
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  adjuntos: AdjuntoPedidoDetalle[];
  droguerias: Catalogo[];
  iaHabilitada: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<CotizacionDetalle | null>(null);
  const [iaAbierta, setIaAbierta] = useState(false);
  const [precargaIa, setPrecargaIa] = useState<CotizacionExtraidaIa | null>(null);
  const [secuenciaIa, setSecuenciaIa] = useState(0);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const compulsa = compararCotizaciones(cotizaciones, { exigeMarca, precioGuia });
  const editable = !soloLectura && puedeCotizar(estadoPedido);
  // Con una sola cotización (aunque no cotice) ya se puede adjudicar por acuerdo con el médico.
  const hayAdjudicacionActiva = !soloLectura && puedeAdjudicar(estadoPedido) && cotizaciones.length > 0;
  const montoAcordado = acuerdoMedico ? montoSinCotizacionUnica : null;
  const diferenciaAcuerdo = ahorroDelAcuerdo(montoAcordado, compulsa.mejorOferta);
  // Con acuerdo o repartido, lo que se paga no es la mejor oferta.
  const guia = montoSinCotizacionUnica === null ? compulsa : ahorroContraGuia(montoSinCotizacionUnica, precioGuia);

  const abrirNueva = () => {
    setEditando(null);
    setPrecargaIa(null);
    setAbierto(true);
    setMensaje(null);
  };
  const abrirEdicion = (c: CotizacionDetalle) => {
    setEditando(c);
    setPrecargaIa(null);
    setIaAbierta(false);
    setAbierto(true);
    setMensaje(null);
  };
  const aplicarOfertaIa = (oferta: CotizacionExtraidaIa) => {
    setEditando(null);
    setPrecargaIa(oferta);
    setSecuenciaIa((n) => n + 1);
    setAbierto(true);
    setMensaje(null);
  };

  const renderLista = (titulo: string, lista: CotizacionDetalle[]) => {
    if (lista.length === 0) return null;
    return (
      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-oscuro">{titulo}</h4>
        <TablaCotizaciones
          lista={lista}
          mejorOfertaId={compulsa.mejorOferta?.id ?? null}
          cotizacionesAdjudicadas={cotizacionesAdjudicadas}
          alEditar={editable ? abrirEdicion : null}
        />
      </div>
    );
  };

  return (
    <section aria-labelledby="ped-cotizaciones" className="panel space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="ped-cotizaciones" className="subtitulo">
          {TEXTOS_PEDIDOS.cotizacionesCompulsa} ({cotizaciones.length})
        </h3>
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {iaHabilitada && (
              <button
                type="button"
                className="boton-sec"
                onClick={() => {
                  setIaAbierta((v) => !v);
                  setMensaje(null);
                }}
              >
                {iaAbierta ? "Ocultar IA" : TEXTOS_IA.leerCotizacionBtn}
              </button>
            )}
            {!abierto && (
              <button type="button" className="boton-sec" onClick={abrirNueva}>
                {TEXTOS_PEDIDOS.cargarCotizacion}
              </button>
            )}
          </div>
        )}
      </div>

      {editable && !iaHabilitada && !abierto && (
        <p className="text-xs text-gris">{TEXTOS_IA.noConfiguradaAviso}</p>
      )}

      {editable && iaAbierta && (
        <AsistenteCotizacionIa
          pedidoId={pedidoId}
          adjuntos={adjuntos}
          alAplicarOferta={aplicarOfertaIa}
          alCerrar={() => setIaAbierta(false)}
        />
      )}

      {montoAcordado !== null && (
        <p className={`aviso ${diferenciaAcuerdo === null ? "" : diferenciaAcuerdo >= 0 ? "aviso-ok" : "aviso-atencion"}`}>
          {TEXTOS_PEDIDOS.avisoAcuerdo(
            formatoMoneda(montoAcordado),
            diferenciaAcuerdo === null
              ? null
              : TEXTOS_PEDIDOS.comparacionAcuerdo(diferenciaAcuerdo, formatoMoneda(Math.abs(diferenciaAcuerdo))),
          )}
        </p>
      )}

      {guia.ahorroVsGuia !== null && (
        <p className={`aviso ${guia.ahorroVsGuia >= 0 ? "aviso-ok" : "aviso-atencion"}`}>
          {TEXTOS_PEDIDOS.ahorroVsGuiaTexto(formatoMoneda(guia.ahorroVsGuia), guia.porcentajeAhorroVsGuia)}
        </p>
      )}

      {editable && abierto && (
        <FormCotizacion
          key={editando?.id ?? `ia-${secuenciaIa}`}
          pedidoId={pedidoId}
          items={items}
          droguerias={droguerias}
          editando={editando}
          precargaIa={editando ? null : precargaIa}
          secundario={hayAdjudicacionActiva}
          alCerrar={() => {
            setAbierto(false);
            setPrecargaIa(null);
          }}
          alGuardarOk={(msg) => {
            setMensaje(msg);
            setPrecargaIa(null);
            setIaAbierta(false);
          }}
        />
      )}

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>

      {cotizaciones.length === 0 ? (
        <p className="text-sm text-gris">{TEXTOS_PEDIDOS.sinCotizacionesCorto}</p>
      ) : (
        <div className="space-y-4">
          {renderLista(TEXTOS_PEDIDOS.completasElegibles, compulsa.completasElegibles)}
          {renderLista(TEXTOS_PEDIDOS.parcialesSeparadas, compulsa.parcialesElegibles)}
          {renderLista(TEXTOS_PEDIDOS.excluidasPorMarca, compulsa.excluidasPorMarca)}
          {renderLista(TEXTOS_PEDIDOS.noCotizanLista, compulsa.noCotizan)}
        </div>
      )}
    </section>
  );
}
