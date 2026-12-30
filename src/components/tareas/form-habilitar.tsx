"use client";

import { useState, useTransition, type FormEvent } from "react";
import { habilitarTarea } from "@/app/(portal)/tareas/acciones";
import { TEXTOS } from "@/lib/tareas/textos";
import { largo, LIMITES, validarMotivo, validarPlazo } from "@/lib/tareas/validar";

// "Habilitar" una tarea vencida: motivo y nueva fecha límite, los dos
// obligatorios. La fecha arranca VACÍA a propósito (pedido de Agustín, 27/11):
// quien habilita tiene que elegirla. `minimo` viene del servidor ("ahora" en
// hora de Argentina). Campos controlados + onSubmit.
export function FormHabilitar({
  tareaId,
  minimo,
  abierto = false,
}: {
  tareaId: number;
  minimo: string;
  abierto?: boolean; // en el detalle arranca abierto; en la lista, con un botón
}) {
  const [mostrar, setMostrar] = useState(abierto);
  const [motivo, setMotivo] = useState("");
  const [hasta, setHasta] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [guardando, iniciar] = useTransition();
  const id = `habilitar-${tareaId}`;

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problema = validarMotivo(motivo) ?? validarPlazo(hasta, new Date());
    if (problema) return setError(problema);
    setError(null);
    iniciar(async () => {
      const r = await habilitarTarea(tareaId, motivo, hasta);
      if (r?.error) setError(r.error);
      else setListo(true);
    });
  };

  if (listo) return <p className="aviso aviso-ok">{TEXTOS.habilitadaOk}</p>;

  if (!mostrar) {
    return (
      <button type="button" className="boton min-h-11" onClick={() => setMostrar(true)}>
        {TEXTOS.habilitar}
      </button>
    );
  }

  return (
    <form onSubmit={enviar} className="max-w-2xl space-y-3" noValidate aria-labelledby={`${id}-titulo`}>
      <h4 id={`${id}-titulo`} className="text-base font-semibold text-oscuro">
        {TEXTOS.habilitarTitulo}
      </h4>
      <p className="text-sm text-gris">{TEXTOS.ayudaHabilitar}</p>
      <p className="aviso aviso-atencion text-sm">{TEXTOS.privacidad}</p>
      <div>
        <label htmlFor={`${id}-motivo`} className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaMotivoHabilitar}
        </label>
        <textarea
          id={`${id}-motivo`}
          rows={3}
          className="campo"
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value);
            if (error) setError(null);
          }}
          aria-describedby={`${id}-motivo-ayuda`}
        />
        <p id={`${id}-motivo-ayuda`} className="mt-1.5 flex flex-wrap justify-between gap-2 text-sm text-gris">
          <span>{TEXTOS.ayudaMotivoHabilitar}</span>
          <span>
            {largo(motivo)}/{LIMITES.motivoMax}
          </span>
        </p>
      </div>
      <div className="max-w-xs">
        <label htmlFor={`${id}-hasta`} className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaNuevaFecha}
        </label>
        <input
          id={`${id}-hasta`}
          type="datetime-local"
          className="campo"
          min={minimo}
          value={hasta}
          required
          onChange={(e) => {
            setHasta(e.target.value);
            if (error) setError(null);
          }}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton min-h-11" disabled={guardando}>
          {guardando ? TEXTOS.guardando : TEXTOS.guardarHabilitar}
        </button>
        {!abierto && (
          <button
            type="button"
            className="boton-sec min-h-11"
            disabled={guardando}
            onClick={() => {
              setMostrar(false);
              setError(null);
            }}
          >
            {TEXTOS.cancelar}
          </button>
        )}
      </div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </form>
  );
}
