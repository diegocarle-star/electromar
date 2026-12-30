"use client";

import { useState, useTransition, type FormEvent } from "react";
import { actualizarSeguimientoPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { CamposMontosSur } from "@/components/coberturas/pedidos/campos-montos-sur";
import type { ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import {
  ESTADOS_SUR_PEDIDO,
  NOMBRE_ESTADO_SUR,
  puedeEditarSeguimiento,
  type EstadoPedido,
  type EstadoSurPedido,
} from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarSeguimiento } from "@/lib/coberturas/pedidos-validar";
import { tieneItemsSur } from "@/lib/coberturas/sur";

const aTexto = (n: number | null) => (typeof n === "number" ? String(n).replace(".", ",") : "");

export function FormSeguimiento({
  pedidoId,
  estadoPedido,
  soloLectura,
  informadoInicial,
  facturaInicial,
  surEstadoInicial,
  lugarInicial,
  autorizadoPorInicial,
  observacionesIniciales,
  items,
}: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  soloLectura: boolean;
  informadoInicial: boolean;
  facturaInicial: boolean;
  surEstadoInicial: EstadoSurPedido;
  lugarInicial: string | null;
  autorizadoPorInicial: string | null;
  observacionesIniciales: string | null;
  items: ItemPedidoDetalle[];
}) {
  const tieneSur = tieneItemsSur(items);
  const itemsConSur = items.filter((i) => i.aplicaSur);

  const mapaMontosInicial = () => {
    const mapa: Record<number, string> = {};
    for (const it of itemsConSur) mapa[it.id] = aTexto(it.montoSur);
    return mapa;
  };

  const [informadoCoberturas, setInformadoCoberturas] = useState(informadoInicial);
  const [facturaRecibida, setFacturaRecibida] = useState(facturaInicial);
  const [surEstado, setSurEstado] = useState<EstadoSurPedido>(surEstadoInicial);
  const [lugarEntrega, setLugarEntrega] = useState(lugarInicial ?? "");
  const [autorizadoPorTexto, setAutorizadoPorTexto] = useState(autorizadoPorInicial ?? "");
  const [observaciones, setObservaciones] = useState(observacionesIniciales ?? "");
  const [montos, setMontos] = useState<Record<number, string>>(mapaMontosInicial);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const firmaServidor = `${informadoInicial}|${facturaInicial}|${surEstadoInicial}|${lugarInicial ?? ""}|${autorizadoPorInicial ?? ""}|${observacionesIniciales ?? ""}|${itemsConSur.map((i) => `${i.id}:${i.montoSur ?? ""}`).join(",")}`;
  const [firmaPrevia, setFirmaPrevia] = useState(firmaServidor);
  if (firmaServidor !== firmaPrevia) {
    setFirmaPrevia(firmaServidor);
    setInformadoCoberturas(informadoInicial);
    setFacturaRecibida(facturaInicial);
    setSurEstado(surEstadoInicial);
    setLugarEntrega(lugarInicial ?? "");
    setAutorizadoPorTexto(autorizadoPorInicial ?? "");
    setObservaciones(observacionesIniciales ?? "");
    setMontos(mapaMontosInicial());
  }

  if (soloLectura || !puedeEditarSeguimiento(estadoPedido)) return null;

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);

    let montosSurPayload: { itemId: number; montoSur: string | null }[] | undefined;
    if (tieneSur) {
      if (surEstado === "no_aplica") {
        const aLimpiar = itemsConSur.filter((it) => it.montoSur !== null);
        if (aLimpiar.length > 0) montosSurPayload = aLimpiar.map((it) => ({ itemId: it.id, montoSur: null }));
      } else {
        montosSurPayload = itemsConSur.map((it) => {
          const val = (montos[it.id] ?? "").trim();
          return { itemId: it.id, montoSur: val === "" ? null : val };
        });
      }
    }

    const payload = {
      informadoCoberturas,
      facturaRecibida,
      ...(tieneSur ? { surEstado, tieneSur } : {}),
      lugarEntrega,
      autorizadoPorTexto,
      observaciones,
      ...(montosSurPayload ? { montosSur: montosSurPayload } : {}),
    };

    const v = validarSeguimiento(payload);
    if (!v.ok) {
      setError(v.error);
      return;
    }

    iniciar(async () => {
      const r = await actualizarSeguimientoPedido(pedidoId, payload);
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS_PEDIDOS.seguimientoGuardado);
    });
  };

  const esUnicoPasoPrincipal = estadoPedido === "dispensado";

  return (
    <section aria-labelledby="ped-seguimiento" className="panel space-y-4">
      <h3 id="ped-seguimiento" className="subtitulo">
        {TEXTOS_PEDIDOS.seguimientoSur}
      </h3>
      <form onSubmit={enviar} className="space-y-4" noValidate>
        <div className="flex flex-wrap gap-6">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={informadoCoberturas} onChange={(e) => setInformadoCoberturas(e.target.checked)} />
            {TEXTOS_PEDIDOS.informadoCoberturasLabel}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={facturaRecibida} onChange={(e) => setFacturaRecibida(e.target.checked)} />
            {TEXTOS_PEDIDOS.facturaRecibidaLabel}
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="seg-lugar" etiqueta={TEXTOS_PEDIDOS.campoLugarEntrega}>
            <input id="seg-lugar" className="campo" maxLength={LIMITES_PEDIDOS.lugarEntregaMax} value={lugarEntrega} onChange={(e) => setLugarEntrega(e.target.value)} />
          </Campo>
          <Campo id="seg-aut" etiqueta={TEXTOS_PEDIDOS.autorizadoPorLabel}>
            <input id="seg-aut" className="campo" maxLength={LIMITES_PEDIDOS.autorizadoPorMax} value={autorizadoPorTexto} onChange={(e) => setAutorizadoPorTexto(e.target.value)} />
          </Campo>
        </div>

        {tieneSur && (
          <div className="space-y-3 border-t border-linea-suave pt-3">
            <div className="max-w-xs">
              <Campo id="seg-sur-estado" etiqueta={TEXTOS_PEDIDOS.surEstadoLabel}>
                <select
                  id="seg-sur-estado"
                  className="campo"
                  value={surEstado}
                  onChange={(e) => {
                    setSurEstado(e.target.value as EstadoSurPedido);
                    setError(null);
                  }}
                >
                  {ESTADOS_SUR_PEDIDO.map((s) => (
                    <option key={s} value={s}>
                      {NOMBRE_ESTADO_SUR[s]}
                    </option>
                  ))}
                </select>
              </Campo>
            </div>
            {surEstado !== "no_aplica" && (
              <CamposMontosSur
                prefijoId="seg-sur-item"
                titulo="Montos SUR por ítem"
                items={itemsConSur}
                valores={montos}
                alCambiar={(itemId, val) => {
                  setMontos((prev) => ({ ...prev, [itemId]: val }));
                  setError(null);
                }}
              />
            )}
          </div>
        )}

        <Campo id="seg-obs" etiqueta={TEXTOS_PEDIDOS.campoObservaciones}>
          <textarea id="seg-obs" rows={2} className="campo" maxLength={LIMITES_PEDIDOS.observacionesPedidoMax} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
        </Campo>

        <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
        <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

        <button type="submit" className={esUnicoPasoPrincipal ? "boton" : "boton-sec"} disabled={guardando}>
          {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.guardarSeguimiento}
        </button>
      </form>
    </section>
  );
}
