"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { registrarAdjuntoPedido } from "@/app/(portal)/coberturas/pedidos/adjuntos-acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import {
  claveArchivoElegido,
  elegirArchivosPedido,
  subirAdjuntoPedido,
  type ArchivoPedidoElegido,
} from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import type { AdjuntoPedidoDetalle, CotizacionDetalle } from "@/lib/coberturas-pedidos";
import {
  ERRORES_ADJUNTOS_COB,
  MAX_ADJUNTOS_POR_PEDIDO,
  NOMBRE_TIPO_ADJUNTO_COB,
  tamanoLegible,
  TIPOS_ADJUNTO_COB,
  type TipoAdjuntoCob,
} from "@/lib/coberturas/adjuntos";
import { NOMBRE_TIPO_OFERTA, type EstadoPedido } from "@/lib/coberturas/estados";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

export function SeccionAdjuntosPedido({
  pedidoId,
  estadoPedido,
  soloLectura,
  adjuntos,
  cotizaciones,
}: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  soloLectura: boolean;
  adjuntos: AdjuntoPedidoDetalle[];
  cotizaciones: CotizacionDetalle[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<TipoAdjuntoCob>("receta");
  const [cotizacionId, setCotizacionId] = useState("");
  const [elegidos, setElegidos] = useState<ArchivoPedidoElegido[]>([]);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [subiendo, iniciar] = useTransition();

  const editable = !soloLectura && estadoPedido !== "anulado";
  const cupoRestante = Math.max(0, MAX_ADJUNTOS_POR_PEDIDO - adjuntos.length);
  const cupoDisponible = cupoRestante > 0;
  const cotizacionDe = new Map(cotizaciones.map((c) => [c.id, c]));

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const lista = e.target.files;
    setMensaje(null);
    if (!lista || lista.length === 0) return;

    const r = await elegirArchivosPedido(lista, cupoRestante, elegidos);
    e.target.value = "";

    const avisos: string[] = [...r.errores];
    if (r.omitidosPorCupo > 0) {
      avisos.push(
        `Se omitieron ${r.omitidosPorCupo} archivo(s) porque el pedido admite hasta ${MAX_ADJUNTOS_POR_PEDIDO} adjuntos en total.`,
      );
    }
    if (r.validos.length > 0) {
      setElegidos((prev) => [...prev, ...r.validos]);
    }
    setError(avisos.length > 0 ? avisos.join(" ") : null);
  };

  const quitarElegido = (clave: string) => {
    setElegidos((prev) => prev.filter((item) => claveArchivoElegido(item.archivo) !== clave));
    setError(null);
  };

  const subir = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (elegidos.length === 0 || subiendo) return;
    setError(null);
    setMensaje(null);

    const lote = [...elegidos];
    const cotNum = tipo === "cotizacion" && cotizacionId !== "" ? Number(cotizacionId) : null;

    iniciar(async () => {
      const fallidos: ArchivoPedidoElegido[] = [];
      const errores: string[] = [];
      let subidosOk = 0;

      for (let i = 0; i < lote.length; i++) {
        const item = lote[i];
        setProgreso(lote.length > 1 ? `Subiendo ${i + 1} de ${lote.length}…` : "Subiendo…");
        const subido = await subirAdjuntoPedido(item, pedidoId);
        if (!subido) {
          fallidos.push(item);
          errores.push(`${item.nombre}: no se pudo subir.`);
          continue;
        }
        const res = await registrarAdjuntoPedido(pedidoId, {
          ...subido,
          tipo,
          cotizacionId: cotNum,
        });
        if (res.error) {
          fallidos.push(item);
          errores.push(`${item.nombre}: ${res.error}`);
          continue;
        }
        subidosOk += 1;
      }

      setProgreso(null);
      setElegidos(fallidos);
      if (fallidos.length === 0) {
        setCotizacionId("");
        if (inputRef.current) inputRef.current.value = "";
      }
      if (subidosOk > 0) {
        setMensaje(
          subidosOk === 1
            ? "Adjunto guardado en el pedido."
            : `Se guardaron ${subidosOk} adjuntos en el pedido.`,
        );
      }
      if (errores.length > 0) {
        setError(errores.join(" "));
      }
    });
  };

  return (
    <section aria-labelledby="ped-adjuntos" className="panel space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="ped-adjuntos" className="subtitulo">
          Adjuntos del pedido ({adjuntos.length} / {MAX_ADJUNTOS_POR_PEDIDO})
        </h3>
        <span className="text-xs text-gris">
          Podés elegir varias fotos o PDF a la vez (JPG, PNG, WebP o PDF, máx. 4 MB c/u)
        </span>
      </div>

      {editable && !cupoDisponible && (
        <p className="aviso aviso-atencion">{ERRORES_ADJUNTOS_COB.limite_adjuntos}</p>
      )}

      {editable && cupoDisponible && (
        <form onSubmit={subir} className="space-y-3 rounded-[var(--radius-medio)] border border-linea p-3.5" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo id="cob-adj-tipo" etiqueta="Tipo de adjunto">
              <select
                id="cob-adj-tipo"
                className="campo"
                disabled={subiendo}
                value={tipo}
                onChange={(e) => {
                  const nuevo = e.target.value as TipoAdjuntoCob;
                  setTipo(nuevo);
                  if (nuevo !== "cotizacion") setCotizacionId("");
                  setError(null);
                }}
              >
                {TIPOS_ADJUNTO_COB.map((t) => (
                  <option key={t} value={t}>
                    {NOMBRE_TIPO_ADJUNTO_COB[t]}
                  </option>
                ))}
              </select>
            </Campo>

            {tipo === "cotizacion" && cotizaciones.length > 0 && (
              <Campo id="cob-adj-cot" etiqueta="Cotización vinculada (opcional)">
                <select
                  id="cob-adj-cot"
                  className="campo"
                  disabled={subiendo}
                  value={cotizacionId}
                  onChange={(e) => setCotizacionId(e.target.value)}
                >
                  <option value="">Sin vincular</option>
                  {cotizaciones.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.drogueriaNombre} · {NOMBRE_TIPO_OFERTA[c.tipoOferta]}
                    </option>
                  ))}
                </select>
              </Campo>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="cob-adj-archivo" className="sr-only">
              Elegir archivos o fotos para adjuntar al pedido
            </label>
            <input
              ref={inputRef}
              id="cob-adj-archivo"
              type="file"
              multiple
              disabled={subiendo || elegidos.length >= cupoRestante}
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="max-w-full text-sm file:mr-3 file:rounded-[var(--radius-chico)] file:border file:border-linea file:bg-superficie-2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-oscuro"
              onChange={alElegir}
            />
            <button type="submit" className="boton-sec" disabled={elegidos.length === 0 || subiendo}>
              {subiendo
                ? (progreso ?? "Subiendo…")
                : elegidos.length > 1
                  ? `Subir ${elegidos.length} adjuntos`
                  : "Subir adjunto"}
            </button>
          </div>

          {elegidos.length > 0 && (
            <ul className="space-y-1.5 rounded-[var(--radius-chico)] bg-superficie-2 p-2.5 text-xs">
              {elegidos.map((item) => {
                const clave = claveArchivoElegido(item.archivo);
                return (
                  <li key={clave} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-tinta [overflow-wrap:anywhere]">
                      {item.nombre} <span className="text-gris">({tamanoLegible(item.archivo.size)})</span>
                    </span>
                    <button
                      type="button"
                      disabled={subiendo}
                      onClick={() => quitarElegido(clave)}
                      className="font-semibold text-bordo underline-offset-4 hover:underline"
                    >
                      Quitar
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
        </form>
      )}

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>

      {adjuntos.length === 0 ? (
        <p className="text-sm text-gris">Todavía no hay adjuntos cargados en este pedido.</p>
      ) : (
        <ul className="divide-y divide-linea-suave text-sm">
          {adjuntos.map((a) => {
            const cot = a.cotizacionId !== null ? cotizacionDe.get(a.cotizacionId) : undefined;
            const href = `/coberturas/adjuntos/${a.id}`;
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="etiqueta-nuevo border border-linea">{NOMBRE_TIPO_ADJUNTO_COB[a.tipo]}</span>
                    <span className="font-semibold text-oscuro [overflow-wrap:anywhere]">{a.nombre}</span>
                    <span className="text-xs text-gris">({tamanoLegible(a.bytes)})</span>
                  </div>
                  <p className="text-xs text-gris [overflow-wrap:anywhere]">
                    {formatoFechaHoraAR(a.creadoEn)} · {a.cargadoPorNombre}
                    {cot ? ` · Cotización: ${cot.drogueriaNombre} (${NOMBRE_TIPO_OFERTA[cot.tipoOferta]})` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a href={href} target="_blank" rel="noopener" className="boton-sec chico">
                    Ver
                  </a>
                  <a href={`${href}?descargar=1`} className="boton-sec chico">
                    Descargar
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
