"use client";

import { useState, useTransition, type FormEvent } from "react";
import { guardarMiCumple, quitarMiCumple, type ResultadoCumple } from "./acciones-cumple";
import { diaMesLargo } from "@/lib/novedades/fechas";
import { TEXTOS } from "@/lib/novedades/textos";
import { DiaMes } from "@/components/novedades/form-efemeride";

// "Mi cumpleaños": día y mes (sin año), Guardar y Quitar. Campos controlados
// + onSubmit/transición (no <form action>, que resetea los select).
export function FormCumple({ actual }: { actual: { dia: number; mes: number } | null }) {
  const [dia, setDia] = useState(actual?.dia ?? 1);
  const [mes, setMes] = useState(actual?.mes ?? 1);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [guardando, iniciar] = useTransition();
  const cambio = !actual || dia !== actual.dia || mes !== actual.mes;

  const correr = (accion: () => Promise<ResultadoCumple>, ok: string) => {
    setMensaje(null);
    iniciar(async () => {
      const r = await accion();
      setMensaje(r.error ? { ok: false, texto: r.error } : { ok: true, texto: ok });
    });
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    correr(() => guardarMiCumple(dia, mes), TEXTOS.miCumpleGuardado);
  };

  return (
    <form onSubmit={enviar} className="mt-5 space-y-4 panel">
      <p className="text-sm text-gris">
        {actual ? TEXTOS.miCumpleCargado(diaMesLargo(actual.dia, actual.mes)) : TEXTOS.miCumpleSinCargar}
      </p>
      <fieldset>
        <legend className="sr-only">{TEXTOS.miCumpleTitulo}</legend>
        <DiaMes
          idBase="mi-cumple"
          dia={dia}
          mes={mes}
          onCambio={(d, m) => {
            setDia(d);
            setMes(m);
            setMensaje(null);
          }}
        />
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="boton min-h-11" disabled={guardando || !cambio}>
          {guardando ? TEXTOS.marcando : TEXTOS.miCumpleGuardar}
        </button>
        {actual && (
          <button
            type="button"
            className="enlace-accion px-2 text-sm font-semibold text-bordo underline-offset-4 hover:underline"
            disabled={guardando}
            onClick={() => correr(quitarMiCumple, TEXTOS.miCumpleQuitado)}
          >
            {TEXTOS.miCumpleQuitar}
          </button>
        )}
      </div>
      <div aria-live="polite">
        {mensaje && <p className={`text-sm font-semibold ${mensaje.ok ? "text-ok" : "text-error"}`}>{mensaje.texto}</p>}
      </div>
    </form>
  );
}
