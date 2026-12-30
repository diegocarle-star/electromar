"use client";

import { useActionState } from "react";
import { CampoClave } from "@/components/campo-clave";
import { iniciarSesion, type EstadoLogin } from "./acciones";

export function FormLogin() {
  const [estado, accion, enviando] = useActionState<EstadoLogin, FormData>(iniciarSesion, {});

  return (
    <form action={accion} className="mt-8 space-y-5" noValidate>
      <div>
        <label htmlFor="usuario" className="mb-1.5 block text-sm font-semibold">
          Usuario
        </label>
        <input
          id="usuario"
          name="usuario"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={estado.usuario}
          className="campo"
          aria-describedby={estado.error ? "error-login" : undefined}
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">
          Contraseña
        </label>
        <CampoClave
          id="password"
          name="password"
          autoComplete="current-password"
          required
          aria-describedby={estado.error ? "error-login" : undefined}
        />
      </div>

      {estado.error && (
        <p id="error-login" role="alert" className="aviso aviso-error text-sm text-error">
          {estado.error}
        </p>
      )}

      <button type="submit" className="boton w-full" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
