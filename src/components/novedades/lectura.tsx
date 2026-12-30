"use client";

import { startTransition, useEffect, useState, useTransition, type FormEvent } from "react";
import { marcarComunicadoLeido } from "@/app/(portal)/novedades/acciones";
import { TEXTOS } from "@/lib/novedades/textos";

// Comunicado que NO pide confirmación: al abrirlo queda leído. Se hace desde
// el navegador (como en consultas) y no al armar la página: así no se marca
// leído solo porque alguien pidió la página sin verla, y el recuadro del
// inicio se actualiza enseguida.
export function MarcarLeidoAlAbrir({ comunicadoId }: { comunicadoId: number }) {
  useEffect(() => {
    startTransition(async () => {
      await marcarComunicadoLeido(comunicadoId);
    });
  }, [comunicadoId]);
  return null;
}

// Comunicado que pide confirmación: botón "Leí este comunicado".
export function BotonConfirmarLectura({ comunicadoId }: { comunicadoId: number }) {
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const confirmar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await marcarComunicadoLeido(comunicadoId);
      if (r.error) setError(r.error);
    });
  };

  return (
    <form onSubmit={confirmar} className="space-y-3">
      <p className="aviso aviso-atencion text-sm">{TEXTOS.pideConfirmacion}</p>
      <button type="submit" className="boton min-h-11" disabled={guardando}>
        {guardando ? TEXTOS.confirmando : TEXTOS.botonConfirmar}
      </button>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </form>
  );
}
