"use client";

import { useState, useTransition, type FormEvent } from "react";
import { repartirAdjudicacion } from "@/app/(portal)/coberturas/pedidos/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { CamposMontosSur } from "@/components/coberturas/pedidos/campos-montos-sur";
import { RepartoMedicamento } from "@/components/coberturas/pedidos/reparto-medicamento";
import type { CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import { ahorroDelAcuerdo, compararCotizaciones } from "@/lib/coberturas/compulsa";
import { ERRORES_PEDIDOS, TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarReparto } from "@/lib/coberturas/pedidos-validar";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";
import { evaluarEleccion, type Reparto, type ResultadoEleccion } from "@/lib/coberturas/reparto";

const aTexto = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

// Lo que se puede avisar en pantalla sin llamar al servidor.
function problemaDeEleccion(eleccion: ResultadoEleccion, motivo: string): string | null {
  if (eleccion.faltaElegir) return TEXTOS_PEDIDOS.repartoFaltaElegir;
  if (eleccion.unaSolaDrogueria) return TEXTOS_PEDIDOS.repartoUnaSolaDrogueria;
  if (eleccion.requiereMotivo && motivo.trim().length < LIMITES_PEDIDOS.motivoMin) return ERRORES_PEDIDOS.motivo_requerido;
  return null;
}

export function FormReparto({
  pedidoId,
  exigeMarca,
  items,
  cotizaciones,
  reparto,
  autorizadoPorInicial,
  hoy,
}: {
  pedidoId: number;
  exigeMarca: boolean;
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  reparto: Reparto;
  autorizadoPorInicial: string | null;
  hoy: string;
}) {
  const itemsConSur = items.filter((i) => i.aplicaSur);
  const [elegidas, setElegidas] = useState<Record<number, number>>({});
  const [motivo, setMotivo] = useState("");
  const [autorizadoPor, setAutorizadoPor] = useState(autorizadoPorInicial ?? "");
  const [fecha, setFecha] = useState(hoy);
  // Igual que en el acuerdo: se muestra lo guardado y se manda solo lo editado.
  const [surEditados, setSurEditados] = useState<Record<number, string>>({});
  const montosSur = { ...Object.fromEntries(itemsConSur.map((i) => [i.id, aTexto(i.montoSur)])), ...surEditados };
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  // Se calcula en cada render: si un refresco deja una elección sin precio, deja de contar.
  const eleccion = evaluarEleccion(reparto, elegidas);
  const diferencia = eleccion.faltaElegir
    ? null
    : ahorroDelAcuerdo(eleccion.total, compararCotizaciones(cotizaciones, { exigeMarca }).mejorOferta);

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    const payload = {
      reparto: eleccion.elegidas.map((x) => ({ itemId: x.itemId, cotizacionId: x.oferta.cotizacionId })),
      motivoEleccion: motivo,
      autorizadoPorTexto: autorizadoPor,
      fechaAutorizacion: fecha,
      montosSur: Object.entries(surEditados).map(([id, montoSur]) => ({ itemId: Number(id), montoSur: montoSur.trim() })),
    };
    const problema = problemaDeEleccion(eleccion, motivo);
    const v = validarReparto(payload, hoy);
    if (problema !== null || !v.ok) {
      setError(problema ?? (v.ok ? null : v.error));
      return;
    }
    iniciar(async () => {
      const r = await repartirAdjudicacion(pedidoId, payload);
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS_PEDIDOS.pedidoAdjudicado);
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      {reparto.items.map((item) => (
        <RepartoMedicamento
          key={item.itemId}
          nombre={items.find((i) => i.id === item.itemId)?.descripcion ?? ""}
          item={item}
          elegida={elegidas[item.itemId]}
          alElegir={(cotizacionId) => {
            setElegidas((previas) => ({ ...previas, [item.itemId]: cotizacionId }));
            setError(null);
          }}
        />
      ))}

      <div aria-live="polite" className="border-t border-linea-suave pt-3">
        <p className="text-base font-semibold text-oscuro">
          {TEXTOS_PEDIDOS.repartoTotal}: {formatoMoneda(eleccion.total)}
        </p>
        {diferencia !== null && (
          <p className="text-sm font-semibold text-oscuro">
            {TEXTOS_PEDIDOS.comparacionAcuerdo(diferencia, formatoMoneda(Math.abs(diferencia)))}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo
            id="rep-motivo"
            etiqueta={`${TEXTOS_PEDIDOS.motivoEleccionLabel}${eleccion.requiereMotivo ? " (obligatorio)" : " (opcional)"}`}
            ayuda={TEXTOS_PEDIDOS.repartoMotivoAyuda}
          >
            <input
              id="rep-motivo"
              className="campo"
              required={eleccion.requiereMotivo}
              maxLength={LIMITES_PEDIDOS.motivoMax}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                setError(null);
              }}
            />
          </Campo>
        </div>
        <Campo id="rep-fecha" etiqueta={TEXTOS_PEDIDOS.fechaAutorizacionLabel}>
          <input id="rep-fecha" type="date" max={hoy} className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
      </div>

      <Campo id="rep-aut" etiqueta={TEXTOS_PEDIDOS.autorizadoPorLabel}>
        <input id="rep-aut" className="campo" maxLength={LIMITES_PEDIDOS.autorizadoPorMax} value={autorizadoPor} onChange={(e) => setAutorizadoPor(e.target.value)} />
      </Campo>

      <CamposMontosSur
        prefijoId="rep-sur"
        titulo={TEXTOS_PEDIDOS.montosSurPrecargaLabel}
        ayuda={TEXTOS_PEDIDOS.repartoSurAyuda}
        items={itemsConSur}
        valores={montosSur}
        alCambiar={(itemId, valor) => setSurEditados((previos) => ({ ...previos, [itemId]: valor }))}
      />

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <button type="submit" className="boton" disabled={guardando}>
        {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.adjudicar}
      </button>
    </form>
  );
}
