"use client";

import { useState, useTransition, type FormEvent } from "react";
import { cambiarEstadoPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { NOMBRE_ESTADO_PEDIDO, transicionesPermitidas, type EstadoPedido } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarCambioEstado } from "@/lib/coberturas/pedidos-validar";

export function AccionesEstadoPedido({
  pedidoId,
  estadoActual,
  soloLectura,
  hoy,
}: {
  pedidoId: number;
  estadoActual: EstadoPedido;
  soloLectura: boolean;
  hoy: string;
}) {
  const permitidas = soloLectura ? [] : transicionesPermitidas(estadoActual);
  const noAnular = permitidas.filter((e) => e !== "anulado");
  const puedeAnular = permitidas.includes("anulado");

  const [fecha, setFecha] = useState(hoy);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  if (permitidas.length === 0) return null;

  const moverA = (hacia: EstadoPedido) => {
    setError(null);
    setMensaje(null);
    const necesitaFecha = hacia === "en_cotizacion" || hacia === "en_autorizacion";
    const v = validarCambioEstado({ desde: estadoActual, hacia, motivo: "", fecha: necesitaFecha ? fecha : "" }, hoy);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await cambiarEstadoPedido(pedidoId, { desde: estadoActual, hacia, motivo: "", fecha: necesitaFecha ? fecha : "" });
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS_PEDIDOS.estadoActualizado);
    });
  };

  const enviarAnulacion = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    const v = validarCambioEstado({ desde: estadoActual, hacia: "anulado", motivo, fecha: "" }, hoy);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await cambiarEstadoPedido(pedidoId, { desde: estadoActual, hacia: "anulado", motivo, fecha: "" });
      if (r?.error) {
        setError(r.error);
        return;
      }
      setAnulando(false);
      setMotivo("");
      setMensaje(TEXTOS_PEDIDOS.estadoActualizado);
    });
  };

  const muestraFecha = noAnular.some((e) => e === "en_cotizacion" || e === "en_autorizacion");

  return (
    <section aria-label="Cambiar estado del pedido" className="panel space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {muestraFecha && (
          <div>
            <label htmlFor="ped-estado-fecha" className="mb-1 block text-xs font-semibold text-gris">
              Fecha del pase
            </label>
            <input
              id="ped-estado-fecha"
              type="date"
              max={hoy}
              className="campo"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {noAnular.map((dest) => (
            <button
              key={dest}
              type="button"
              className="boton-sec"
              disabled={ocupado}
              onClick={() => moverA(dest)}
            >
              Pasar a {NOMBRE_ESTADO_PEDIDO[dest]}
            </button>
          ))}
          {puedeAnular && !anulando && (
            <button
              type="button"
              className="boton-sec"
              disabled={ocupado}
              onClick={() => {
                setAnulando(true);
                setError(null);
              }}
            >
              {TEXTOS_PEDIDOS.anularPedido}
            </button>
          )}
        </div>
      </div>

      {anulando && (
        <form onSubmit={enviarAnulacion} className="space-y-3 border-t border-linea-suave pt-3" noValidate>
          <p className="aviso aviso-error">Anular un pedido es definitivo: no se borra, pero no vuelve a abrirse.</p>
          <div>
            <label htmlFor="ped-motivo-anul" className="mb-1 block text-sm font-semibold">
              {TEXTOS_PEDIDOS.motivoAnulacionLabel}
            </label>
            <textarea
              id="ped-motivo-anul"
              rows={2}
              className="campo max-w-xl"
              maxLength={LIMITES_PEDIDOS.motivoMax}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton-sec" disabled={ocupado}>
              {ocupado ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.confirmarAnulacion}
            </button>
            <button type="button" className="enlace-accion text-sm font-semibold text-gris" onClick={() => setAnulando(false)}>
              {TEXTOS_PEDIDOS.cancelar}
            </button>
          </div>
        </form>
      )}

      <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </section>
  );
}
