"use client";

import { useState, useTransition, type FormEvent } from "react";
import { registrarDispensaPedido } from "@/app/(portal)/coberturas/pedidos/acciones";
import { puedeDispensar, type EstadoPedido } from "@/lib/coberturas/estados";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { LIMITES_PEDIDOS, validarDispensa } from "@/lib/coberturas/pedidos-validar";

export function FormDispensa({
  pedidoId,
  estadoPedido,
  soloLectura,
  lugarInicial,
  observacionesIniciales,
  hoy,
}: {
  pedidoId: number;
  estadoPedido: EstadoPedido;
  soloLectura: boolean;
  lugarInicial: string | null;
  observacionesIniciales: string | null;
  hoy: string;
}) {
  const [fecha, setFecha] = useState(hoy);
  const [lugarEntrega, setLugarEntrega] = useState(lugarInicial ?? "");
  const [observaciones, setObservaciones] = useState(observacionesIniciales ?? "");
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  if (soloLectura || !puedeDispensar(estadoPedido)) return null;

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setMensaje(null);
    const payload = { fecha, lugarEntrega, observaciones };
    const v = validarDispensa(payload, hoy);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await registrarDispensaPedido(pedidoId, payload);
      if (r?.error) setError(r.error);
      else setMensaje(TEXTOS_PEDIDOS.dispensaRegistrada);
    });
  };

  return (
    <section aria-labelledby="ped-dispensa" className="panel space-y-4">
      <h3 id="ped-dispensa" className="subtitulo">
        {TEXTOS_PEDIDOS.dispensa}
      </h3>
      <form onSubmit={enviar} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="disp-fecha" className="mb-1 block text-sm font-semibold">
              {TEXTOS_PEDIDOS.fechaDispensaLabel}
            </label>
            <input
              id="disp-fecha"
              type="date"
              max={hoy}
              className="campo"
              value={fecha}
              onChange={(e) => {
                setFecha(e.target.value);
                setError(null);
              }}
            />
          </div>
          <div>
            <label htmlFor="disp-lugar" className="mb-1 block text-sm font-semibold">
              {TEXTOS_PEDIDOS.campoLugarEntrega}
            </label>
            <input
              id="disp-lugar"
              className="campo"
              maxLength={LIMITES_PEDIDOS.lugarEntregaMax}
              value={lugarEntrega}
              onChange={(e) => setLugarEntrega(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label htmlFor="disp-obs" className="mb-1 block text-sm font-semibold">
            {TEXTOS_PEDIDOS.campoObservaciones}
          </label>
          <textarea
            id="disp-obs"
            rows={2}
            className="campo"
            maxLength={LIMITES_PEDIDOS.observacionesPedidoMax}
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </div>

        <div role="status">{mensaje && <p className="text-sm font-semibold text-ok">{mensaje}</p>}</div>
        <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

        <button type="submit" className="boton" disabled={guardando}>
          {guardando ? TEXTOS_PEDIDOS.guardando : TEXTOS_PEDIDOS.registrarDispensa}
        </button>
      </form>
    </section>
  );
}
