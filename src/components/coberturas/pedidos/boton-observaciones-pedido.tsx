"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { guardarObservacionesPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarObservacionesPedido } from "@/lib/coberturas/pedidos-validar";

export function BotonObservacionesPedido({
  pedidoId,
  numeroPedido,
  observacionesIniciales,
  soloLectura = false,
  compacto = false,
  etiquetaPersonalizada,
}: {
  pedidoId: number;
  numeroPedido: number;
  observacionesIniciales: string | null;
  soloLectura?: boolean;
  compacto?: boolean;
  etiquetaPersonalizada?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [abierto, setAbierto] = useState(false);
  const propBase = observacionesIniciales ?? "";
  const [ultimoGuardado, setUltimoGuardado] = useState<{ base: string; valor: string } | null>(null);
  const valorActual = ultimoGuardado && ultimoGuardado.base === propBase ? ultimoGuardado.valor : propBase;
  const [borrador, setBorrador] = useState(propBase);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (abierto && !dlg.open) dlg.showModal();
    else if (!abierto && dlg.open) dlg.close();
  }, [abierto]);

  const abrir = () => {
    setBorrador(valorActual);
    setError(null);
    setAbierto(true);
  };

  const cerrar = () => {
    if (guardando) return;
    setAbierto(false);
    setError(null);
  };

  const guardar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = validarObservacionesPedido(borrador);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setError(null);
    iniciar(async () => {
      const r = await guardarObservacionesPedido(pedidoId, borrador);
      if (r.error) {
        setError(r.error);
        return;
      }
      setUltimoGuardado({ base: propBase, valor: v.datos ?? "" });
      setAbierto(false);
    });
  };

  const tieneTexto = valorActual.trim().length > 0;
  const etiqueta =
    etiquetaPersonalizada ??
    (compacto
      ? TEXTOS_PEDIDOS.observacionesBtn
      : tieneTexto
        ? TEXTOS_PEDIDOS.editarObservaciones
        : TEXTOS_PEDIDOS.agregarObservaciones);

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        title={tieneTexto ? valorActual : TEXTOS_PEDIDOS.agregarObservaciones}
        className="boton-sec chico inline-flex items-center gap-1.5"
      >
        <span>{etiqueta}</span>
        {tieneTexto && (
          <span
            aria-label="Tiene observaciones cargadas"
            className="inline-block h-2 w-2 rounded-full bg-bordo"
          />
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={`obs-titulo-${pedidoId}`}
        onClose={() => {
          if (!guardando) setAbierto(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) cerrar();
        }}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-[var(--radius-grande)] border border-linea bg-superficie p-0 text-tinta shadow-xl backdrop:bg-black/45"
      >
        <form onSubmit={guardar} className="space-y-4 p-5" noValidate>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 id={`obs-titulo-${pedidoId}`} className="subtitulo">
                {TEXTOS_PEDIDOS.observacionesBtn} — Pedido #{numeroPedido}
              </h3>
              {soloLectura && (
                <p className="mt-1 text-xs text-gris">
                  Podés agregar o editar observaciones sin modificar los datos cerrados del pedido histórico.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={cerrar}
              disabled={guardando}
              className="boton-sec chico"
            >
              Cerrar
            </button>
          </div>

          <div>
            <label htmlFor={`obs-texto-${pedidoId}`} className="mb-1.5 block text-sm font-semibold">
              {TEXTOS_PEDIDOS.observacionesBtn}
            </label>
            <textarea
              id={`obs-texto-${pedidoId}`}
              rows={6}
              className="campo"
              maxLength={LIMITES_PEDIDOS.observacionesPedidoMax}
              placeholder="Escribí aclaraciones, seguimiento, llamados o notas internas de este pedido…"
              value={borrador}
              onChange={(e) => {
                setBorrador(e.target.value);
                setError(null);
              }}
            />
            <p className="mt-1 text-right text-xs text-gris">
              {[...borrador].length} / {LIMITES_PEDIDOS.observacionesPedidoMax}
            </p>
          </div>

          <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" onClick={cerrar} disabled={guardando} className="boton-sec">
              {TEXTOS_PEDIDOS.cancelar}
            </button>
            <button type="submit" disabled={guardando} className="boton">
              {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.guardarObservaciones}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
