"use client";

import { useState, useTransition } from "react";
import { publicarLote } from "@/app/(portal)/recibos/cargar/acciones";

// Paso 4: resumen y confirmación. Se envía con onSubmit + startTransition
// (no con <form action>) porque la casilla es un campo controlado.
export function FormPublicar({
  loteId,
  titulo,
  lista,
  sinAsignar,
}: {
  loteId: number;
  titulo: string;
  lista: { persona: string; archivo: string }[]; // los que se publican
  sinAsignar: number;
}) {
  const [confirmo, setConfirmo] = useState(false);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const n = lista.length;

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmo) return;
    empezar(async () => {
      setError(null);
      const r = await publicarLote(loteId);
      if (r.error) setError(r.error);
    });
  }

  if (n === 0) {
    return (
      <p className="rounded-medio border border-dashed border-linea bg-superficie px-5 py-4 text-gris">
        Para publicar, asigná al menos un archivo a una persona.
      </p>
    );
  }

  return (
    <form onSubmit={enviar} className="panel">
      <p className="text-lg font-semibold text-oscuro">
        Se {n === 1 ? "publica 1 recibo" : `publican ${n} recibos`}
        {sinAsignar > 0 && `; ${sinAsignar === 1 ? "1 queda" : `${sinAsignar} quedan`} sin asignar`}.
      </p>
      <ul className="mt-3 max-w-[60ch] space-y-1">
        {lista.map((x) => (
          <li key={x.archivo + x.persona}>
            <span className="font-semibold">{x.persona}</span>{" "}
            <span className="break-all text-gris">· {x.archivo}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 max-w-[68ch] space-y-2 text-gris">
        <p>Al publicar, cada persona ve su recibo al momento. Después no se puede reasignar, quitar ni reemplazar ninguno.</p>
        {sinAsignar > 0 && (
          <p className="font-semibold text-bordo">
            Los archivos sin asignar no los ve nadie, pero quedan guardados y después de publicar no se pueden borrar. Si no
            son de nadie, quitalos antes.
          </p>
        )}
        <p>Si te olvidaste de alguien, después vas a poder agregar su recibo.</p>
      </div>
      <label className="mt-5 flex items-start gap-2">
        <input
          type="checkbox"
          checked={confirmo}
          onChange={(e) => setConfirmo(e.target.checked)}
          className="mt-1 h-4 w-4 accent-oscuro"
        />
        <span>Revisé la lista: cada recibo está asignado a la persona correcta ({titulo}).</span>
      </label>
      <div aria-live="polite">{error && <p className="mt-3 text-sm font-semibold text-error">{error}</p>}</div>
      <button type="submit" className="boton mt-5" disabled={!confirmo || pendiente}>
        {pendiente ? "Publicando…" : n === 1 ? "Publicar 1 recibo" : `Publicar ${n} recibos`}
      </button>
    </form>
  );
}
