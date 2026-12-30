"use client";

import { useState, useTransition, type FormEvent } from "react";
import { guardarCotizacion } from "@/app/(portal)/coberturas/pedidos/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { CamposMontosSur } from "@/components/coberturas/pedidos/campos-montos-sur";
import type { Catalogo } from "@/lib/coberturas";
import type { CotizacionDetalle, ItemPedidoDetalle } from "@/lib/coberturas-pedidos";
import {
  ESTADOS_COTIZACION,
  NOMBRE_ESTADO_COTIZACION,
  NOMBRE_TIPO_OFERTA,
  TIPOS_OFERTA,
  type EstadoCotizacion,
  type TipoOferta,
} from "@/lib/coberturas/estados";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import type { CotizacionExtraidaIa } from "@/lib/coberturas/ia/tipos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarCotizacion } from "@/lib/coberturas/pedidos-validar";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";
import { diferenciaDePrecios } from "@/lib/coberturas/reparto";

const aTextoNum = (n: number | null | undefined) => (typeof n === "number" ? String(n).replace(".", ",") : "");

export function FormCotizacion({
  pedidoId,
  items,
  droguerias,
  editando,
  precargaIa = null,
  secundario = false,
  alCerrar,
  alGuardarOk,
}: {
  pedidoId: number;
  items: ItemPedidoDetalle[];
  droguerias: Catalogo[];
  editando: CotizacionDetalle | null;
  precargaIa?: CotizacionExtraidaIa | null;
  secundario?: boolean;
  alCerrar: () => void;
  alGuardarOk: (msg: string) => void;
}) {
  const esEdicion = editando !== null;
  const iaActiva = !esEdicion ? precargaIa : null;
  const opcionesDrogueria = droguerias.filter((d) => d.activo || d.id === editando?.drogueriaId);
  const drogaIaValida =
    iaActiva?.drogueriaId && opcionesDrogueria.some((d) => d.id === iaActiva.drogueriaId)
      ? String(iaActiva.drogueriaId)
      : "";

  const [drogueriaId, setDrogueriaId] = useState(editando ? String(editando.drogueriaId) : drogaIaValida);
  const [estado, setEstado] = useState<EstadoCotizacion>(editando?.estado ?? iaActiva?.estado ?? "completa");
  const [tipoOferta, setTipoOferta] = useState<TipoOferta>(editando?.tipoOferta ?? iaActiva?.tipoOferta ?? "marca");
  const [importe, setImporte] = useState(aTextoNum(editando ? editando.importe : iaActiva?.importe));
  const [plazoEntrega, setPlazoEntrega] = useState(editando?.plazoEntrega ?? iaActiva?.plazoEntrega ?? "");
  const [plazoPago, setPlazoPago] = useState(editando?.plazoPago ?? iaActiva?.plazoPago ?? "");
  const [observaciones, setObservaciones] = useState(editando?.observaciones ?? iaActiva?.observaciones ?? "");
  const [desglose, setDesglose] = useState<Record<number, string>>(() => {
    const mapa: Record<number, string> = {};
    if (editando) {
      for (const d of editando.desglose ?? []) mapa[d.item_id] = aTextoNum(d.importe);
    } else if (iaActiva) {
      for (const d of iaActiva.desglose) mapa[d.itemId] = aTextoNum(d.importe);
    }
    return mapa;
  });
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  // Solo informa: el total cargado nunca se pisa ni se bloquea el guardado.
  const noSuman = estado === "no_cotiza" ? null : diferenciaDePrecios(items.map((it) => desglose[it.id] ?? ""), importe);

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const sinCotizar = estado === "no_cotiza";
    const listaDesglose = sinCotizar
      ? undefined
      : items.map((it) => ({ itemId: it.id, importe: (desglose[it.id] ?? "").trim() })).filter((x) => x.importe !== "");

    const payload = {
      drogueriaId: Number(drogueriaId),
      estado,
      tipoOferta,
      importe: sinCotizar ? "" : importe,
      ...(listaDesglose && listaDesglose.length > 0 ? { desglose: listaDesglose } : {}),
      plazoEntrega,
      plazoPago,
      observaciones,
    };

    const v = validarCotizacion(payload);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await guardarCotizacion(pedidoId, payload);
      if (r?.error) {
        setError(r.error);
        return;
      }
      alGuardarOk(TEXTOS_PEDIDOS.cotizacionGuardada);
      alCerrar();
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-[var(--radius-medio)] border border-linea p-4" noValidate>
      {iaActiva && (
        <p className="aviso aviso-ok text-sm">
          {TEXTOS_IA.cotizacionPrecargada}
          {!iaActiva.drogueriaId && iaActiva.drogueriaTexto
            ? ` Droguería leída: "${iaActiva.drogueriaTexto}".`
            : ""}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo id="cot-drog" etiqueta={TEXTOS_PEDIDOS.drogueriaLabel}>
          <select id="cot-drog" className="campo" disabled={esEdicion} value={drogueriaId} onChange={(e) => { setDrogueriaId(e.target.value); setError(null); }}>
            <option value="">Elegí una droguería…</option>
            {opcionesDrogueria.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nombre}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="cot-oferta" etiqueta={TEXTOS_PEDIDOS.tipoOfertaLabel}>
          <select id="cot-oferta" className="campo" disabled={esEdicion} value={tipoOferta} onChange={(e) => setTipoOferta(e.target.value as TipoOferta)}>
            {TIPOS_OFERTA.map((t) => (
              <option key={t} value={t}>
                {NOMBRE_TIPO_OFERTA[t]}
              </option>
            ))}
          </select>
        </Campo>
        <Campo id="cot-estado" etiqueta={TEXTOS_PEDIDOS.estadoCotizacionLabel}>
          <select id="cot-estado" className="campo" value={estado} onChange={(e) => { setEstado(e.target.value as EstadoCotizacion); setError(null); }}>
            {ESTADOS_COTIZACION.map((c) => (
              <option key={c} value={c}>
                {NOMBRE_ESTADO_COTIZACION[c]}
              </option>
            ))}
          </select>
        </Campo>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Campo id="cot-importe" etiqueta={TEXTOS_PEDIDOS.importeTotalLabel}>
          <input id="cot-importe" className="campo" inputMode="decimal" disabled={estado === "no_cotiza"} value={estado === "no_cotiza" ? "" : importe} onChange={(e) => { setImporte(e.target.value); setError(null); }} />
        </Campo>
        <Campo id="cot-ent" etiqueta={TEXTOS_PEDIDOS.plazoEntregaLabel}>
          <input id="cot-ent" className="campo" maxLength={LIMITES_PEDIDOS.plazoMax} value={plazoEntrega} onChange={(e) => setPlazoEntrega(e.target.value)} />
        </Campo>
        <Campo id="cot-pago" etiqueta={TEXTOS_PEDIDOS.plazoPagoLabel}>
          <input id="cot-pago" className="campo" maxLength={LIMITES_PEDIDOS.plazoMax} value={plazoPago} onChange={(e) => setPlazoPago(e.target.value)} />
        </Campo>
      </div>

      {estado !== "no_cotiza" && (
        <CamposMontosSur
          prefijoId="cot-desg"
          titulo={TEXTOS_PEDIDOS.desglosePorItemLabel}
          ayuda={TEXTOS_PEDIDOS.desglosePorItemAyuda}
          items={items}
          valores={desglose}
          alCambiar={(itemId, val) => setDesglose((prev) => ({ ...prev, [itemId]: val }))}
        />
      )}

      <div aria-live="polite">
        {noSuman && (
          <p className="aviso aviso-atencion text-sm">
            {TEXTOS_PEDIDOS.preciosNoSuman(formatoMoneda(noSuman.suma), formatoMoneda(noSuman.total))}
          </p>
        )}
      </div>

      <Campo id="cot-obs" etiqueta={TEXTOS_PEDIDOS.campoObservaciones}>
        <textarea id="cot-obs" rows={2} className="campo" maxLength={LIMITES_PEDIDOS.observacionesCotizacionMax} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} />
      </Campo>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={secundario ? "boton-sec" : "boton"} disabled={guardando}>
          {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.guardarCotizacion}
        </button>
        <button type="button" className="boton-sec" onClick={alCerrar} disabled={guardando}>
          {TEXTOS_PEDIDOS.cancelar}
        </button>
      </div>
    </form>
  );
}
