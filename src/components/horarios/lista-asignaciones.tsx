"use client";

// Historial de asignaciones (vigentes y próximas + pasadas). `anularAsignacion`
// quita una asignación puntual (perfil + valid_from). `valid_to` es EXCLUSIVO
// en la base; en pantalla se muestra como fecha inclusiva ("Vigente hasta el…")
// cuando existe. Sin reabrir ni recalcular acá.
import { useState, useTransition } from "react";
import { anularAsignacion } from "@/app/(portal)/admin/horarios/acciones";
import type { AsignacionLista } from "@/lib/horarios";
import { sumarDiasISO } from "@/lib/presencia/fechas";
import { fechaVisible } from "@/lib/presencia/formato";
import { ConfirmarQuitar } from "./confirmar-quitar";
import { mensajeErrorHorario, MensajeError } from "./comun";

export function ListaAsignaciones({ asignaciones }: { asignaciones: AsignacionLista[] }) {
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function anular(a: AsignacionLista) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await anularAsignacion({ perfilId: a.perfil_id, validFrom: a.valid_from });
      if (r.error) setError(mensajeErrorHorario(r.error));
      else setAviso("Asignación anulada.");
    });
  }

  return (
    <section className="panel mt-6" aria-labelledby="lista-asignaciones">
      <h3 id="lista-asignaciones" className="subtitulo">
        Asignaciones
      </h3>
      {aviso && (
        <p role="status" className="aviso aviso-ok mt-3">
          {aviso}
        </p>
      )}
      <MensajeError texto={error} />

      {asignaciones.length === 0 ? (
        <p className="mt-4 text-gris">No hay asignaciones.</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {asignaciones.map((a) => (
            <li key={`${a.perfil_id}-${a.valid_from}`} className="fila-tarjeta">
              <div className="min-w-0">
                <p className="break-words font-semibold text-oscuro">{a.perfil_nombre}</p>
                <p className="mt-0.5 text-sm text-gris">
                  {a.horario_nombre} · desde {fechaVisible(a.valid_from)} · {a.valid_to == null ? "sin fecha de fin" : `hasta ${fechaVisible(sumarDiasISO(a.valid_to, -1))}`}
                </p>
              </div>
              <ConfirmarQuitar
                textoBoton="Anular"
                etiquetaBoton={`Anular asignación de ${a.perfil_nombre} desde ${fechaVisible(a.valid_from)}`}
                pregunta="¿Anular esta asignación?"
                textoConfirmar="Sí, anular"
                deshabilitado={pendiente}
                alConfirmar={() => anular(a)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
