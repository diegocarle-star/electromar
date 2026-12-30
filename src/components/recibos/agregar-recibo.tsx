"use client";

import { useRef, useState, useTransition } from "react";
import { agregarReciboPublicado } from "@/app/(portal)/recibos/cargar/acciones";
import { rutaArchivo } from "@/lib/recibos/formato";
import type { Empleado } from "@/lib/recibos-carga";
import { descartarDeStorage, subirAStorage, validarArchivo } from "./archivo";

// Agregar el recibo de alguien que quedó afuera de una carga ya publicada.
// Solo para personas que todavía no tienen recibo en esa carga. Sale
// publicado al momento y queda anotado quién lo agregó.
export function AgregarRecibo({
  loteId,
  demo,
  disponibles,
}: {
  loteId: number;
  demo: boolean;
  disponibles: Empleado[]; // activos sin recibo en esta carga
}) {
  const [perfilId, setPerfilId] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [confirmo, setConfirmo] = useState(false);
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const persona = disponibles.find((e) => e.id === perfilId);

  if (disponibles.length === 0) {
    return <p className="text-gris">Todas las personas activas ya tienen su recibo en esta carga.</p>;
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!persona || !archivo || !confirmo) return;
    empezar(async () => {
      setError(null);
      setOk(null);
      const problema = await validarArchivo(archivo);
      if (problema) return setError(problema);

      const ruta = rutaArchivo(loteId, crypto.randomUUID());
      if (!demo) {
        const errorSubida = await subirAStorage(ruta, archivo);
        if (errorSubida) return setError(errorSubida);
      }
      const r = await agregarReciboPublicado({ loteId, ruta, nombre: archivo.name, tamano: archivo.size, perfilId: persona.id });
      if (r.error) {
        if (!demo) await descartarDeStorage(ruta);
        return setError(r.error);
      }
      setOk(`Listo: ${persona.nombre} ya puede ver su recibo.`);
      setPerfilId("");
      setArchivo(null);
      setConfirmo(false);
      if (input.current) input.current.value = "";
    });
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="agregar-persona" className="mb-1.5 block text-sm font-semibold">
            Persona
          </label>
          <select id="agregar-persona" value={perfilId} onChange={(e) => setPerfilId(e.target.value)} className="campo">
            <option value="">Elegí a quién…</option>
            {disponibles.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre} ({e.usuario})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="agregar-archivo" className="mb-1.5 block text-sm font-semibold">
            Archivo PDF (hasta 4 MB)
          </label>
          <input
            ref={input}
            id="agregar-archivo"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            className="campo py-2"
          />
        </div>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={confirmo} onChange={(e) => setConfirmo(e.target.checked)} className="mt-1 h-4 w-4 accent-oscuro" />
        <span>
          Confirmo que este recibo es de <strong>{persona?.nombre ?? "la persona elegida"}</strong>. Se publica al momento y
          después no se puede quitar ni reemplazar.
        </span>
      </label>
      <div aria-live="polite">
        {error && <p className="text-sm font-semibold text-error">{error}</p>}
        {ok && <p className="text-sm font-semibold text-ok">{ok}</p>}
      </div>
      <button type="submit" className="boton-sec" disabled={!persona || !archivo || !confirmo || pendiente}>
        {pendiente ? "Agregando…" : "Agregar y publicar"}
      </button>
    </form>
  );
}
