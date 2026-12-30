"use client";

import { useId, useState, useTransition } from "react";
import { cerrarImportacion } from "@/app/(portal)/coberturas/cierres-acciones";
import type { Importacion } from "@/lib/coberturas/cierres";
import { TEXTOS_CIERRE as T } from "@/lib/coberturas/cierres-textos";

// "Cerrar la importación": discreto, al final de la pantalla, y con confirmación que
// explica qué pasa. Es de una sola vez: no hay botón para reabrir. Al cerrar, la
// página se vuelve a pedir (revalidatePath) y pasa a mostrar el aviso de cerrada.
export function CerrarImportacion({ cual }: { cual: Importacion }) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const idTitulo = useId();

  const cerrar = () =>
    iniciar(async () => {
      setError(null);
      const resultado = await cerrarImportacion(cual);
      if ("error" in resultado) {
        setError(resultado.error);
        setConfirmando(false);
      }
    });

  return (
    <section className="mt-12 space-y-3 border-t border-linea-suave pt-6" aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className="text-sm font-semibold text-gris">
        {T.titulo}
      </h3>
      {confirmando ? (
        <div role="group" aria-labelledby={idTitulo} className="aviso aviso-atencion space-y-3">
          <p>{T.advertencia[cual]}</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className="boton chico min-h-11" onClick={cerrar} disabled={ocupado}>
              {ocupado ? T.cerrando : T.confirmar}
            </button>
            {/* autoFocus: la opción segura es la que recibe el foco al abrir la confirmación. */}
            <button type="button" className="boton-sec chico min-h-11" onClick={() => setConfirmando(false)} disabled={ocupado} autoFocus>
              {T.volver}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton-sec chico min-h-11" onClick={() => setConfirmando(true)}>
            {T.cerrar}
          </button>
          <p className="text-sm text-gris">{T.ayuda}</p>
        </div>
      )}
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </section>
  );
}
