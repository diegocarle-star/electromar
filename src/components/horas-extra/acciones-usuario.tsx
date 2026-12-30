"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelarHoraExtraAccion, rendirHoraExtraAccion } from "@/app/(portal)/mi-jornada/horas-extra/acciones";
import { validarRendicionCliente } from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { EstadoHoraExtra } from "@/lib/horas-extra/tipos";

export function AccionesUsuarioHoraExtra({
  id,
  estado,
  rendicionInicial,
}: {
  id: number;
  estado: EstadoHoraExtra;
  rendicionInicial: string | null;
}) {
  const router = useRouter();
  const [confirmandoCancelar, setConfirmandoCancelar] = useState(false);
  const [rendicion, setRendicion] = useState(rendicionInicial ?? "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  if (estado !== "pendiente" && estado !== "aprobada") {
    return null;
  }

  function cancelar() {
    setError("");
    setEnviando(true);
    startTransition(async () => {
      const res = await cancelarHoraExtraAccion(id);
      setEnviando(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setConfirmandoCancelar(false);
      setOkMsg("Pedido cancelado.");
      router.refresh();
    });
  }

  function rendir(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOkMsg("");
    const problema = validarRendicionCliente(rendicion);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    startTransition(async () => {
      const res = await rendirHoraExtraAccion(id, rendicion);
      setEnviando(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setOkMsg("Lo realizado quedó asentado correctamente.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {okMsg && (
        <p role="status" className="aviso aviso-ok text-sm">
          {okMsg}
        </p>
      )}
      {error && (
        <p role="alert" className="aviso aviso-error text-sm">
          {error}
        </p>
      )}

      {estado === "pendiente" && (
        <div className="flex flex-wrap items-center gap-3">
          {!confirmandoCancelar ? (
            <button
              type="button"
              className="boton-sec min-h-11"
              onClick={() => setConfirmandoCancelar(true)}
            >
              Cancelar pedido
            </button>
          ) : (
            <div className="aviso aviso-atencion flex w-full flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium">¿Seguro que querés cancelar este pedido?</span>
              <div className="flex gap-2">
                <button type="button" disabled={enviando} onClick={cancelar} className="boton min-h-11">
                  {enviando ? "Cancelando…" : "Sí, cancelar"}
                </button>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => setConfirmandoCancelar(false)}
                  className="boton-sec min-h-11"
                >
                  No
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {estado === "aprobada" && (
        <form onSubmit={rendir} className="space-y-3 rounded-medio border border-borde-atencion bg-rosa-suave/50 p-4">
          <p className="text-sm font-semibold text-oscuro">{TEXTOS_HORAS_EXTRA.avisoFaltaRendir}</p>
          <p className="text-xs text-gris">{TEXTOS_HORAS_EXTRA.privacidad}</p>
          <div>
            <label htmlFor="he-rendicion" className="block text-sm font-semibold text-oscuro">
              Qué hiciste realmente <span className="text-bordo">*</span>
            </label>
            <textarea
              id="he-rendicion"
              required
              rows={4}
              maxLength={2000}
              value={rendicion}
              onChange={(e) => setRendicion(e.target.value)}
              placeholder="Detallá qué tareas realizaste durante estas horas extra."
              className="campo mt-1 h-auto w-full py-2.5"
            />
          </div>
          <button type="submit" disabled={enviando} className="boton min-h-11">
            {enviando ? "Guardando…" : "Asentar lo realizado"}
          </button>
        </form>
      )}
    </div>
  );
}
