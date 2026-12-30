"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CampoClave } from "@/components/campo-clave";
import { cambiarClave, type EstadoClave } from "../acciones";

const CAMPOS = [
  { name: "actual", label: "Contraseña actual", auto: "current-password" },
  { name: "nueva", label: "Contraseña nueva", auto: "new-password" },
  { name: "repetida", label: "Repetí la contraseña nueva", auto: "new-password" },
] as const;

export function FormClave({ volverHref = "/" }: { volverHref?: string } = {}) {
  const [estado, accion, enviando] = useActionState<EstadoClave, FormData>(cambiarClave, {});
  const formRef = useRef<HTMLFormElement>(null);
  // El resultado que la persona ya "pasó de largo" al volver a escribir. Si corrige los
  // campos, el aviso viejo (por ejemplo "no coinciden") se esconde hasta el próximo envío,
  // para que no quede un error que ya no corresponde.
  const [descartado, setDescartado] = useState<EstadoClave | null>(null);
  const mostrar = estado !== descartado;

  useEffect(() => {
    if (estado.ok) formRef.current?.reset();
  }, [estado]);

  return (
    <form ref={formRef} action={accion} onInput={() => setDescartado(estado)} className="mt-5 space-y-5">
      {CAMPOS.map((c) => (
        <div key={c.name}>
          <label htmlFor={c.name} className="mb-1.5 block text-sm font-semibold">
            {c.label}
          </label>
          <CampoClave
            id={c.name}
            name={c.name}
            autoComplete={c.auto}
            required
            minLength={c.name === "actual" ? undefined : 10}
            className="max-w-sm"
          />
        </div>
      ))}

      <div aria-live="polite">
        {mostrar && estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
        {mostrar && estado.ok && (
          <p className="text-sm font-semibold text-ok">
            Contraseña cambiada. <Link href={volverHref} className="underline">Ir al inicio</Link>
          </p>
        )}
      </div>

      <button type="submit" className="boton" disabled={enviando}>
        {enviando ? "Cambiando…" : "Cambiar contraseña"}
      </button>
    </form>
  );
}
