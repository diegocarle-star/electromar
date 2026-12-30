"use client";

import { useState, useTransition } from "react";
import { guardarCumple, quitarCumple } from "@/app/(portal)/admin/novedades/acciones";
import { diaMesLargo } from "@/lib/novedades/fechas";
import { DiaMes } from "@/components/novedades/form-efemeride";

// Una persona en la pestaña "Cumpleaños": su fecha (día y mes) con
// "Guardar" y "Quitar". Campos controlados + transición.
export function FilaCumple({
  persona,
}: {
  persona: { id: string; usuario: string; nombre: string; dia: number | null; mes: number | null };
}) {
  const cargado = persona.dia !== null && persona.mes !== null;
  const [dia, setDia] = useState(persona.dia ?? 1);
  const [mes, setMes] = useState(persona.mes ?? 1);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [guardando, iniciar] = useTransition();

  const cambio = !cargado || dia !== persona.dia || mes !== persona.mes;

  const correr = (accion: () => Promise<{ ok?: boolean; error?: string }>, ok: string) => {
    setMensaje(null);
    iniciar(async () => {
      const r = await accion();
      setMensaje(r.error ? { ok: false, texto: r.error } : { ok: true, texto: ok });
    });
  };

  return (
    <li className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-linea px-5 py-4 last:border-b-0 sm:px-6">
      <div className="min-w-[12rem]">
        <p className="font-semibold text-tinta">{persona.nombre}</p>
        <p className="text-sm text-gris">
          {persona.usuario} · {cargado ? diaMesLargo(persona.dia as number, persona.mes as number) : "Sin cargar"}
        </p>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => guardarCumple(persona.id, dia, mes), "Guardado.");
        }}
      >
        <fieldset>
          <legend className="sr-only">Cumpleaños de {persona.nombre}</legend>
          <DiaMes
            idBase={`cumple-${persona.id}`}
            dia={dia}
            mes={mes}
            etiquetas={false}
            onCambio={(d, m) => {
              setDia(d);
              setMes(m);
              setMensaje(null);
            }}
          />
        </fieldset>
        <button type="submit" className="boton-sec min-h-11" disabled={guardando || !cambio}>
          Guardar<span className="sr-only"> el cumpleaños de {persona.nombre}</span>
        </button>
        {cargado && (
          <button
            type="button"
            className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-bordo underline-offset-4 hover:underline"
            disabled={guardando}
            onClick={() => correr(() => quitarCumple(persona.id), "Quitado.")}
          >
            Quitar<span className="sr-only"> el cumpleaños de {persona.nombre}</span>
          </button>
        )}
        <span aria-live="polite" className="min-h-11 py-3 text-sm">
          {mensaje && <span className={`font-semibold ${mensaje.ok ? "text-ok" : "text-error"}`}>{mensaje.texto}</span>}
        </span>
      </form>
    </li>
  );
}
