"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { adjudicarPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { CamposMontosSur } from "@/components/coberturas/pedidos/campos-montos-sur";
import type { CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import { compararCotizaciones, cotizacionParaAdjudicar, esCotizacionAdjudicable, requiereMotivoEleccion } from "@/lib/coberturas/compulsa";
import { NOMBRE_ESTADO_COTIZACION, NOMBRE_TIPO_OFERTA, puedeAdjudicar, type EstadoPedido } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarAdjudicacion } from "@/lib/coberturas/pedidos-validar";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";
import { precargarMontosSur, tieneItemsSur } from "@/lib/coberturas/sur";

const aTexto = (n: number | null | undefined) => (typeof n === "number" ? String(n).replace(".", ",") : "");

export function FormAdjudicacion({
  pedidoId,
  estadoPedido,
  exigeMarca,
  soloLectura,
  items,
  cotizaciones,
  autorizadoPorInicial,
  hoy,
}: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  exigeMarca: boolean;
  soloLectura: boolean;
  items: ItemPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
  autorizadoPorInicial: string | null;
  hoy: string;
}) {
  const elegibles = useMemo(() => cotizaciones.filter((c) => esCotizacionAdjudicable(c, exigeMarca)), [cotizaciones, exigeMarca]);
  const { mejorOferta } = useMemo(() => compararCotizaciones(cotizaciones, { exigeMarca }), [cotizaciones, exigeMarca]);

  // null = la persona no eligió: se sigue a la mejor oferta aunque se cargue otra después.
  const [elegidaId, setElegidaId] = useState<number | null>(null);
  const [motivo, setMotivo] = useState("");
  const [autorizadoPor, setAutorizadoPor] = useState(autorizadoPorInicial ?? "");
  const [fecha, setFecha] = useState(hoy);
  const [tocoSur, setTocoSur] = useState(false);

  const elegida = useMemo(() => cotizacionParaAdjudicar(cotizaciones, exigeMarca, elegidaId), [cotizaciones, exigeMarca, elegidaId]);
  const precargados = useMemo(() => {
    const mapa: Record<number, string> = {};
    const auto = elegida ? precargarMontosSur(items, elegida.desglose) : {};
    for (const it of items) {
      if (it.aplicaSur) mapa[it.id] = it.montoSur !== null ? aTexto(it.montoSur) : aTexto(auto[it.id]);
    }
    return mapa;
  }, [items, elegida]);

  const [montosSurEditados, setMontosSurEditados] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  if (soloLectura || !puedeAdjudicar(estadoPedido) || elegibles.length === 0 || !elegida) return null;

  const requiereMotivo = requiereMotivoEleccion(elegida, cotizaciones, exigeMarca);
  const itemsConSur = items.filter((i) => i.aplicaSur);
  const valoresSurVisibles = tocoSur ? { ...precargados, ...montosSurEditados } : precargados;

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    const payload = {
      cotizacionId: elegida.id,
      motivoEleccion: motivo,
      autorizadoPorTexto: autorizadoPor,
      fechaAutorizacion: fecha,
      // Si no se tocaron los montos SUR, se omiten para que SQL aplique el desglose.
      ...(tocoSur && tieneItemsSur(items)
        ? { montosSur: itemsConSur.map((it) => ({ itemId: it.id, montoSur: (valoresSurVisibles[it.id] ?? "").trim() })) }
        : {}),
    };
    const v = validarAdjudicacion(payload, requiereMotivo, hoy);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await adjudicarPedido(pedidoId, payload);
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS_PEDIDOS.pedidoAdjudicado);
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <Campo id="adj-cot" etiqueta={TEXTOS_PEDIDOS.seleccionarCotizacion}>
            <select
              id="adj-cot"
              className="campo"
              value={String(elegida.id)}
              onChange={(e) => {
                setElegidaId(Number(e.target.value));
                setTocoSur(false);
                setMontosSurEditados({});
                setError(null);
              }}
            >
              {elegibles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.drogueriaNombre} · {NOMBRE_ESTADO_COTIZACION[c.estado]} ({NOMBRE_TIPO_OFERTA[c.tipoOferta]}) —{" "}
                  {formatoMoneda(c.importe)}
                  {mejorOferta?.id === c.id ? ` · ${TEXTOS_PEDIDOS.mejorOferta}` : ""}
                </option>
              ))}
            </select>
          </Campo>
        </div>
        <Campo id="adj-fecha" etiqueta={TEXTOS_PEDIDOS.fechaAutorizacionLabel}>
          <input id="adj-fecha" type="date" max={hoy} className="campo" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Campo>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          id="adj-motivo"
          etiqueta={`${TEXTOS_PEDIDOS.motivoEleccionLabel}${requiereMotivo ? " (obligatorio)" : " (opcional)"}`}
          ayuda={TEXTOS_PEDIDOS.motivoRequeridoAyuda}
        >
          <input
            id="adj-motivo"
            className="campo"
            maxLength={LIMITES_PEDIDOS.motivoMax}
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              setElegidaId(elegida.id); // el motivo es de esta cotización
              setError(null);
            }}
          />
        </Campo>
        <Campo id="adj-aut" etiqueta={TEXTOS_PEDIDOS.autorizadoPorLabel}>
          <input id="adj-aut" className="campo" maxLength={LIMITES_PEDIDOS.autorizadoPorMax} value={autorizadoPor} onChange={(e) => setAutorizadoPor(e.target.value)} />
        </Campo>
      </div>

      <CamposMontosSur
        prefijoId="adj-sur"
        titulo={TEXTOS_PEDIDOS.montosSurPrecargaLabel}
        ayuda={TEXTOS_PEDIDOS.montosSurAyuda}
        items={itemsConSur}
        valores={valoresSurVisibles}
        alCambiar={(itemId, val) => {
          setTocoSur(true);
          setElegidaId(elegida.id); // los montos cargados son de esta cotización
          setMontosSurEditados((prev) => ({ ...precargados, ...prev, [itemId]: val }));
        }}
      />

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <button type="submit" className="boton" disabled={guardando}>
        {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.adjudicar}
      </button>
    </form>
  );
}
