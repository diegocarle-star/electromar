"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Icono } from "@/components/marco/icono";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> & {
  id: string;
  className?: string; // para el contenedor (por ejemplo, el ancho)
};

// Campo de contraseña con un botón (el "ojito") para ver lo que se está
// escribiendo. Arranca oculto; el botón solo cambia el tipo del campo, nunca
// manda ni guarda nada distinto.
export function CampoClave({ className = "", ...props }: Props) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={`campo-clave ${className}`}>
      <input
        {...props}
        type={visible ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="campo"
      />
      <button
        type="button"
        className="campo-clave-ojo"
        aria-label={visible ? "Ocultar la contraseña" : "Mostrar la contraseña"}
        aria-pressed={visible}
        aria-controls={props.id}
        onClick={() => setVisible((v) => !v)}
      >
        <Icono nombre={visible ? "ojo-tachado" : "ojo"} />
      </button>
    </div>
  );
}
