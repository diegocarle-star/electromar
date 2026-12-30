"use client";

// Botón de acción chico (Quitar, Anular, Archivar) que pide confirmación en la
// propia pantalla, en lugar de window.confirm. Al abrirse, el foco va a
// "Cancelar" (la opción segura); al cancelar, vuelve al botón de origen.

import { useEffect, useRef, useState } from "react";

export function ConfirmarQuitar({
  textoBoton,
  etiquetaBoton,
  pregunta,
  textoConfirmar,
  deshabilitado = false,
  alConfirmar,
}: {
  textoBoton: string;
  etiquetaBoton: string; // para lectores de pantalla: "Quitar excepción de Ana el 08/12/2026"
  pregunta: string;
  textoConfirmar: string;
  deshabilitado?: boolean;
  alConfirmar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const botonRef = useRef<HTMLButtonElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const volverAlBoton = useRef(false);

  useEffect(() => {
    if (abierto) cancelarRef.current?.focus();
    else if (volverAlBoton.current) {
      volverAlBoton.current = false;
      botonRef.current?.focus();
    }
  }, [abierto]);

  if (!abierto) {
    return (
      <button
        ref={botonRef}
        type="button"
        className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
        onClick={() => setAbierto(true)}
        disabled={deshabilitado}
        aria-label={etiquetaBoton}
      >
        {textoBoton}
      </button>
    );
  }

  return (
    <span role="group" aria-label={pregunta} className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-semibold text-error">{pregunta}</span>
      <button
        type="button"
        className="boton-sec chico border-borde-error text-error"
        onClick={() => {
          setAbierto(false);
          alConfirmar();
        }}
        disabled={deshabilitado}
      >
        {textoConfirmar}
      </button>
      <button
        ref={cancelarRef}
        type="button"
        className="boton-sec chico"
        onClick={() => {
          volverAlBoton.current = true;
          setAbierto(false);
        }}
      >
        Cancelar
      </button>
    </span>
  );
}
