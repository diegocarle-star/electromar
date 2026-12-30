"use client";

import { useState, useTransition, type FormEvent } from "react";
import { acordarConMedico } from "@/app/(portal)/coberturas/pedidos/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { CamposMontosSur } from "@/components/coberturas/pedidos/campos-montos-sur";
import type { CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import { ahorroDelAcuerdo, compararCotizaciones } from "@/lib/coberturas/compulsa";
import { parsearNumero } from "@/lib/coberturas/padron";
import { mensajeParaAcuerdo, TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarAcuerdoMedico } from "@/lib/coberturas/pedidos-validar";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";

const aTexto = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

export function FormAcuerdoMedico({
  pedidoId,
  exigeMarca,
  items,
  cotizaciones,
  autorizadoPorInicial,
  hoy,
}: {
  pedidoId: number;
  exigeMarca: boolean;
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  autorizadoPorInicial: string | null;
  hoy: string;
}) {
  const itemsConSur = items.filter((i) => i.aplicaSur);
  const [monto, setMonto] = useState("");
  const [detalle, setDetalle] = useState("");
  const [autorizadoPor, setAutorizadoPor] = useState(autorizadoPorInicial ?? "");
  const [fecha, setFecha] = useState(hoy);
  // Se muestra lo guardado y se manda solo lo editado acá: así no se pisa un monto
  // que se guardó mientras tanto desde Seguimiento.
  const [surEditados, setSurEditados] = useState<Record<number, string>>({});
  const montosSur = { ...Object.fromEntries(itemsConSur.map((i) => [i.id, aTexto(i.montoSur)])), ...surEditados };
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const importe = parsearNumero(monto);
  const diferencia = ahorroDelAcuerdo(
    typeof importe === "number" && importe > 0 && importe < LIMITES_PEDIDOS.precioMaxExclusive ? importe : null,
    compararCotizaciones(cotizaciones, { exigeMarca }).mejorOferta,
  );

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    const payload = {
      monto,
      detalle,
      autorizadoPorTexto: autorizadoPor,
      fechaAutorizacion: fecha,
      montosSur: Object.entries(surEditados).map(([id, montoSur]) => ({ itemId: Number(id), montoSur: montoSur.trim() })),
    };
    const v = validarAcuerdoMedico(payload, hoy);
    if (!v.ok) {
      setError(mensajeParaAcuerdo(v.error));
      return;
    }
    iniciar(async () => {
      const r = await acordarConMedico(pedidoId, payload);
      if (r?.error) setError(mensajeParaAcuerdo(r.error));
      else setMensaje(TEXTOS_PEDIDOS.acuerdoRegistrado);
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <p className="text-sm text-gris">{TEXTOS_PEDIDOS.acuerdoAyuda}</p>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo id="acu-monto" etiqueta={TEXTOS_PEDIDOS.importeAcordadoLabel} ayuda={TEXTOS_PEDIDOS.importeAcordadoAyuda}>
            <input
              id="acu-monto"
              className="campo"
              inputMode="decimal"
              required
              value={monto}
              onChange={(e) => {
                setMonto(e.target.value);
                setError(null);
              }}
            />
          </Campo>
          <p aria-live="polite" className="mt-1 text-sm font-semibold text-oscuro">
            {diferencia !== null && TEXTOS_PEDIDOS.comparacionAcuerdo(diferencia, formatoMoneda(Math.abs(diferencia)))}
          </p>
        </div>
        <Campo id="acu-fecha" etiqueta={TEXTOS_PEDIDOS.fechaAutorizacionLabel}>
          <input id="acu-fecha" type="date" max={hoy} className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
      </div>

      <Campo id="acu-detalle" etiqueta={TEXTOS_PEDIDOS.detalleAcuerdoLabel} ayuda={TEXTOS_PEDIDOS.detalleAcuerdoAyuda}>
        <textarea
          id="acu-detalle"
          className="campo"
          rows={3}
          required
          maxLength={LIMITES_PEDIDOS.motivoMax}
          value={detalle}
          onChange={(e) => {
            setDetalle(e.target.value);
            setError(null);
          }}
        />
      </Campo>

      <Campo id="acu-aut" etiqueta={TEXTOS_PEDIDOS.autorizadoPorLabel}>
        <input id="acu-aut" className="campo" maxLength={LIMITES_PEDIDOS.autorizadoPorMax} value={autorizadoPor} onChange={(e) => setAutorizadoPor(e.target.value)} />
      </Campo>

      <CamposMontosSur
        prefijoId="acu-sur"
        titulo={TEXTOS_PEDIDOS.montosSurPrecargaLabel}
        items={itemsConSur}
        valores={montosSur}
        alCambiar={(itemId, valor) => setSurEditados((previos) => ({ ...previos, [itemId]: valor }))}
      />

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <button type="submit" className="boton" disabled={guardando}>
        {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.registrarAcuerdo}
      </button>
    </form>
  );
}
