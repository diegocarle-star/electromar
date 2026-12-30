"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { responderCapacitacion, type EstadoCuestionario } from "@/app/(portal)/capacitaciones/acciones";
import type { Pregunta } from "@/lib/capacitaciones";

export function Cuestionario({ capacitacionId, preguntas }: { capacitacionId: number; preguntas: Pregunta[] }) {
  const [estado, accion, enviando] = useActionState<EstadoCuestionario, FormData>(responderCapacitacion, {});
  // Lo elegido se guarda en el estado del componente: así no se pierde
  // cuando el formulario termina de enviarse y se puede corregir y reintentar.
  const [elegidas, setElegidas] = useState<Record<number, number>>({});

  // Se envía "a mano" en vez de con <form action>: cuando un formulario con
  // action termina, React lo resetea y desmarca las opciones elegidas.
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    startTransition(() => accion(datos));
  };

  const resultado = estado.resultado;
  const faltan = preguntas.filter((p) => elegidas[p.id] === undefined).length;

  return (
    <form onSubmit={enviar} className="space-y-6">
      <input type="hidden" name="id" value={capacitacionId} />

      {resultado && (
        <div
          role="status"
          className={`aviso ${resultado.correctas === resultado.total ? "aviso-ok" : "aviso-atencion"}`}
        >
          <p className="text-lg font-semibold text-oscuro">
            Respondiste bien {resultado.correctas} de {resultado.total}.
          </p>
          <p className="mt-1 text-gris">
            {resultado.correctas === resultado.total
              ? "Tu resultado quedó registrado."
              : "Tu resultado quedó registrado. Abajo ves cuáles fallaste; podés corregir y enviar de nuevo."}
          </p>
        </div>
      )}

      <ol className="space-y-5">
        {preguntas.map((p, i) => {
          const detalle = resultado?.detalle.find((d) => d.pregunta === p.id);
          const enviada = resultado?.elegidas[String(p.id)];
          return (
            <li key={p.id} className="panel">
              <fieldset>
                <legend className="font-semibold text-tinta">
                  <span className="mr-2 text-gris">{i + 1}.</span>
                  {p.enunciado}
                </legend>
                <div className="mt-3 space-y-2">
                  {p.opciones.map((o) => {
                    const esCorrecta = detalle?.correcta === o.id;
                    const fallada = detalle && !detalle.acerto && enviada === o.id;
                    return (
                      <label
                        key={o.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-chico border px-3 py-2.5 ${
                          esCorrecta ? "border-ok" : fallada ? "border-error" : "border-linea hover:border-gris"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`p-${p.id}`}
                          value={o.id}
                          required
                          checked={elegidas[p.id] === o.id}
                          onChange={() => setElegidas((prev) => ({ ...prev, [p.id]: o.id }))}
                          className="mt-1 h-4 w-4 shrink-0 accent-oscuro"
                        />
                        <span>
                          {o.texto}
                          {esCorrecta && <span className="ml-2 text-sm font-semibold text-ok">Correcta</span>}
                          {fallada && <span className="ml-2 text-sm font-semibold text-error">Tu respuesta</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite">
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="boton" disabled={enviando}>
          {enviando ? "Enviando…" : resultado ? "Enviar de nuevo" : "Enviar respuestas"}
        </button>
        {faltan > 0 && (
          <p className="text-sm text-gris">
            {faltan === 1 ? "Falta 1 pregunta por responder." : `Faltan ${faltan} preguntas por responder.`}
          </p>
        )}
      </div>
    </form>
  );
}
