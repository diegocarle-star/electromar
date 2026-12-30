"use client";

import { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import {
  anularHoraExtraAccion,
  reabrirRendicionAccion,
  resolverHoraExtraAccion,
} from "@/app/(portal)/admin/horas-extra/acciones";
import { validarMotivoCliente } from "@/lib/horas-extra/calculos";
import { TEXTOS_HORAS_EXTRA } from "@/lib/horas-extra/textos";
import type { EstadoHoraExtra } from "@/lib/horas-extra/tipos";

export function AccionesAdminHoraExtra({
  id,
  estado,
  esPropia,
}: {
  id: number;
  estado: EstadoHoraExtra;
  esPropia: boolean;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [modoExtra, setModoExtra] = useState<"ninguno" | "reabrir" | "anular">("ninguno");
  const [motivoExtra, setMotivoExtra] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  if (esPropia && (estado === "pendiente" || estado === "aprobada" || estado === "rendida")) {
    return (
      <p role="status" className="aviso aviso-atencion text-sm">
        {TEXTOS_HORAS_EXTRA.avisoPropioAdmin}
      </p>
    );
  }

  if (estado !== "pendiente" && estado !== "aprobada" && estado !== "rendida") {
    return null;
  }

  function resolver(decision: "aprobada" | "rechazada") {
    setError("");
    setOkMsg("");
    if (decision === "rechazada") {
      const errM = validarMotivoCliente(motivo);
      if (errM) {
        setError(errM);
        return;
      }
    }
    setEnviando(true);
    startTransition(async () => {
      const res = await resolverHoraExtraAccion(id, decision, motivo);
      setEnviando(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMotivo("");
      setOkMsg(decision === "aprobada" ? "Pedido aprobado." : "Pedido rechazado.");
      router.refresh();
    });
  }

  function confirmarExtra(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setOkMsg("");
    const errM = validarMotivoCliente(motivoExtra);
    if (errM) {
      setError(errM);
      return;
    }
    setEnviando(true);
    startTransition(async () => {
      const res =
        modoExtra === "reabrir"
          ? await reabrirRendicionAccion(id, motivoExtra)
          : await anularHoraExtraAccion(id, motivoExtra);
      setEnviando(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMotivoExtra("");
      setModoExtra("ninguno");
      setOkMsg(modoExtra === "reabrir" ? "Rendición reabierta para que el usuario la complete." : "Pedido anulado.");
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
        <div className="space-y-3 rounded-medio border border-linea-suave bg-superficie-2 p-4">
          <p className="text-sm font-semibold text-oscuro">Resolución del pedido</p>
          <div>
            <label htmlFor="adm-motivo-res" className="block text-xs font-semibold text-gris">
              Comentario / motivo (opcional al aprobar, obligatorio al rechazar)
            </label>
            <textarea
              id="adm-motivo-res"
              rows={2}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ej.: Aprobado para cierre mensual / Motivo del rechazo"
              className="campo mt-1 h-auto w-full py-2"
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={enviando} onClick={() => resolver("aprobada")} className="boton min-h-11">
              {enviando ? "Guardando…" : "Aprobar"}
            </button>
            <button
              type="button"
              disabled={enviando}
              onClick={() => resolver("rechazada")}
              className="boton-sec min-h-11 text-error"
            >
              Rechazar
            </button>
          </div>
        </div>
      )}

      {(estado === "aprobada" || estado === "rendida") && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3">
            {estado === "rendida" && (
              <button
                type="button"
                className="boton-sec min-h-11"
                onClick={() => {
                  setError("");
                  setModoExtra((m) => (m === "reabrir" ? "ninguno" : "reabrir"));
                }}
              >
                Reabrir rendición
              </button>
            )}
            <button
              type="button"
              className="boton-sec min-h-11 text-error"
              onClick={() => {
                setError("");
                setModoExtra((m) => (m === "anular" ? "ninguno" : "anular"));
              }}
            >
              Anular pedido
            </button>
          </div>

          {modoExtra !== "ninguno" && (
            <form onSubmit={confirmarExtra} className="space-y-3 rounded-medio border border-linea-suave bg-superficie-2 p-4">
              <label htmlFor="adm-motivo-extra" className="block text-sm font-semibold text-oscuro">
                {modoExtra === "reabrir" ? "Motivo para reabrir la rendición" : "Motivo de anulación"}{" "}
                <span className="text-bordo">*</span>
              </label>
              <textarea
                id="adm-motivo-extra"
                required
                rows={2}
                maxLength={500}
                value={motivoExtra}
                onChange={(e) => setMotivoExtra(e.target.value)}
                placeholder="Explicá el motivo para que quede registrado en el historial."
                className="campo h-auto w-full py-2"
              />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={enviando} className="boton min-h-11">
                  {enviando ? "Guardando…" : modoExtra === "reabrir" ? "Confirmar reapertura" : "Confirmar anulación"}
                </button>
                <button
                  type="button"
                  disabled={enviando}
                  onClick={() => {
                    setModoExtra("ninguno");
                    setMotivoExtra("");
                  }}
                  className="boton-sec min-h-11"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
