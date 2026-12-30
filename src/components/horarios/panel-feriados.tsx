"use client";

// Feriados globales: fecha + motivo opcional. No cuentan como ausencia.
import { useState, useTransition, type FormEvent } from "react";
import { borrarFeriado, guardarFeriado } from "@/app/(portal)/admin/horarios/acciones";
import type { FeriadoLista } from "@/lib/horarios";
import { fechaVisible } from "@/lib/presencia/formato";
import { ConfirmarQuitar } from "./confirmar-quitar";
import { mensajeErrorHorario, MensajeError, MensajeOk } from "./comun";

export function PanelFeriados({ feriados, hoy }: { feriados: FeriadoLista[]; hoy: string }) {
  const [fecha, setFecha] = useState(hoy);
  const [motivo, setMotivo] = useState("");
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await guardarFeriado({ fecha, motivo });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else {
        setAviso("Feriado guardado.");
        setMotivo("");
      }
    });
  }

  function quitar(fechaFeriado: string) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await borrarFeriado({ fecha: fechaFeriado });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else setAviso("Feriado quitado.");
    });
  }

  return (
    <div className="space-y-6">
      <section className="panel" aria-labelledby="nuevo-feriado">
        <h3 id="nuevo-feriado" className="subtitulo">
          Nuevo feriado
        </h3>
        <p className="mt-1 mb-4 text-gris">Feriado global para todos; no cuenta como ausencia.</p>

        <form onSubmit={enviar} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="feriado-fecha" className="mb-1.5 block text-sm font-semibold">
                Fecha
              </label>
              <input id="feriado-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="campo w-full" required />
            </div>
            <div>
              <label htmlFor="feriado-motivo" className="mb-1.5 block text-sm font-semibold">
                Motivo (opcional)
              </label>
              <input id="feriado-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} className="campo w-full" maxLength={200} />
            </div>
          </div>
          <div>
            <button type="submit" className="boton" disabled={pendiente}>
              Guardar feriado
            </button>
          </div>
        </form>
        <MensajeError texto={error} />
        <MensajeOk texto={aviso} />
      </section>

      <section className="panel" aria-labelledby="lista-feriados">
        <h3 id="lista-feriados" className="subtitulo">
          Feriados cargados
        </h3>
        {feriados.length === 0 ? (
          <p className="mt-4 text-gris">No hay feriados cargados.</p>
        ) : (
          <ul className="mt-4 grid gap-2">
            {feriados.map((f) => (
              <li key={f.fecha} className="fila-tarjeta">
                <div className="min-w-0">
                  <p className="font-semibold text-oscuro">{fechaVisible(f.fecha)}</p>
                  {f.motivo ? <p className="mt-0.5 break-words text-sm text-gris">{f.motivo}</p> : null}
                </div>
                <ConfirmarQuitar
                  textoBoton="Quitar"
                  etiquetaBoton={`Quitar feriado del ${fechaVisible(f.fecha)}`}
                  pregunta="¿Quitar este feriado?"
                  textoConfirmar="Sí, quitar"
                  deshabilitado={pendiente}
                  alConfirmar={() => quitar(f.fecha)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
