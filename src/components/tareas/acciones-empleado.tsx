"use client";

import { useState, useTransition, type FormEvent } from "react";
import { cambiarMiTarea } from "@/app/(portal)/tareas/acciones";
import type { EstadoTarea } from "@/lib/tareas/textos";
import { TEXTOS } from "@/lib/tareas/textos";
import { largo, LIMITES, validarMotivo } from "@/lib/tareas/validar";

type Modo = "botones" | "bloquear" | "completar";

// Botones del empleado en el detalle de SU tarea abierta: "Estoy trabado"
// (pide el motivo), "Ya puedo seguir" y "Marcar completada" (con
// confirmación, porque no se reabre). Campo controlado + onSubmit.
export function AccionesEmpleado({ tareaId, estado }: { tareaId: number; estado: EstadoTarea }) {
  const [modo, setModo] = useState<Modo>("botones");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const hacer = (nuevo: "bloqueada" | "pendiente" | "completada", texto?: string) => {
    setError(null);
    iniciar(async () => {
      const r = await cambiarMiTarea(tareaId, nuevo, texto);
      if (r?.error) setError(r.error);
      else {
        setModo("botones");
        setMotivo("");
      }
    });
  };

  const enviarBloqueo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problema = validarMotivo(motivo);
    if (problema) {
      setError(problema);
      return;
    }
    hacer("bloqueada", motivo);
  };

  if (estado !== "pendiente" && estado !== "bloqueada") return null;

  return (
    <div className="space-y-4">
      {modo === "botones" && (
        <div className="flex flex-wrap gap-3">
          <button type="button" className="boton min-h-11" disabled={guardando} onClick={() => setModo("completar")}>
            {TEXTOS.marcarCompletada}
          </button>
          {estado === "pendiente" ? (
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={() => setModo("bloquear")}>
              {TEXTOS.estoyTrabado}
            </button>
          ) : (
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={() => hacer("pendiente")}>
              {guardando ? TEXTOS.guardando : TEXTOS.yaPuedoSeguir}
            </button>
          )}
        </div>
      )}

      {modo === "completar" && (
        <div className="aviso aviso-atencion space-y-3">
          <p>{TEXTOS.confirmarCompletada}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="boton min-h-11" disabled={guardando} onClick={() => hacer("completada")}>
              {guardando ? TEXTOS.guardando : TEXTOS.siCompletada}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={() => setModo("botones")}>
              {TEXTOS.cancelar}
            </button>
          </div>
        </div>
      )}

      {modo === "bloquear" && (
        <form onSubmit={enviarBloqueo} className="max-w-2xl space-y-3" noValidate>
          <p className="aviso aviso-atencion">{TEXTOS.privacidad}</p>
          <div>
            <label htmlFor="motivo-bloqueo" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.etiquetaMotivoBloqueo}
            </label>
            <textarea
              id="motivo-bloqueo"
              rows={3}
              className="campo"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (error) setError(null);
              }}
              aria-describedby="motivo-bloqueo-ayuda"
              autoFocus
            />
            <p id="motivo-bloqueo-ayuda" className="mt-1.5 flex flex-wrap justify-between gap-2 text-sm text-gris">
              <span>{TEXTOS.ayudaMotivoBloqueo}</span>
              <span>
                {largo(motivo)}/{LIMITES.motivoMax}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11" disabled={guardando}>
              {guardando ? TEXTOS.guardando : TEXTOS.guardarBloqueo}
            </button>
            <button
              type="button"
              className="boton-sec min-h-11"
              disabled={guardando}
              onClick={() => {
                setModo("botones");
                setError(null);
              }}
            >
              {TEXTOS.cancelar}
            </button>
          </div>
        </form>
      )}

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </div>
  );
}
