"use client";

// Lista de horarios (activos) como filas de tarjeta, con editar + archivar (la
// confirmación va en la propia fila); resumen de días y almuerzo. La acción
// primaria de la pantalla vive en el editor.
import { useState, useTransition } from "react";
import { archivarHorario } from "@/app/(portal)/admin/horarios/acciones";
import type { HorarioLista } from "@/lib/horarios";
import { ConfirmarQuitar } from "./confirmar-quitar";
import { etiquetaDia, mensajeErrorHorario, MensajeError } from "./comun";

function resumenDias(h: HorarioLista): string {
  if (h.dias.length === 0) return "Sin días";
  return h.dias
    .slice()
    .sort((a, b) => a.dia - b.dia)
    .map((d) => `${etiquetaDia(d.dia).slice(0, 3)} ${d.entrada}–${d.salida}`)
    .join(" · ");
}

function resumenAlmuerzo(h: HorarioLista): string {
  if (!h.almuerzo_desde || !h.almuerzo_hasta) return "Sin almuerzo";
  return `${h.almuerzo_desde}–${h.almuerzo_hasta}${h.descontar_almuerzo ? " (descontado)" : ""}`;
}

export function ListaHorarios({ horarios, editandoId, alEditar }: { horarios: HorarioLista[]; editandoId: number | null; alEditar: (id: number | null) => void }) {
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  function archivar(id: number) {
    setError(null);
    setAviso(null);
    startTransition(async () => {
      const r = await archivarHorario(id);
      if (r.error) setError(mensajeErrorHorario(r.error));
      else {
        setAviso("Horario archivado.");
        if (editandoId === id) alEditar(null);
      }
    });
  }

  return (
    <section className="panel mt-6" aria-labelledby="lista-horarios">
      <h3 id="lista-horarios" className="subtitulo">
        Horarios
      </h3>
      {aviso && (
        <p role="status" className="aviso aviso-ok mt-3">
          {aviso}
        </p>
      )}
      <MensajeError texto={error} />

      {horarios.length === 0 ? (
        <p className="mt-4 text-gris">No hay horarios. Creá uno arriba.</p>
      ) : (
        <ul className="mt-4 grid gap-2">
          {horarios.map((h) => (
            <li key={h.id} className="fila-tarjeta">
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-oscuro">{h.nombre}</p>
                <p className="mt-0.5 text-sm text-gris">{resumenDias(h)}</p>
                <p className="mt-1 text-sm text-gris">
                  Almuerzo: {resumenAlmuerzo(h)} · Tolerancia: llegada {h.tolerancia_llegada_min} min, salida {h.tolerancia_salida_min} min
                </p>
              </div>
              <span className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                  onClick={() => alEditar(editandoId === h.id ? null : h.id)}
                  disabled={pendiente}
                  aria-label={`${editandoId === h.id ? "Cerrar" : "Editar"} ${h.nombre}`}
                >
                  {editandoId === h.id ? "Cerrar" : "Editar"}
                </button>
                <ConfirmarQuitar
                  textoBoton="Archivar"
                  etiquetaBoton={`Archivar ${h.nombre}`}
                  pregunta="¿Archivar? Lo ya asignado sigue."
                  textoConfirmar="Sí, archivar"
                  deshabilitado={pendiente}
                  alConfirmar={() => archivar(h.id)}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
