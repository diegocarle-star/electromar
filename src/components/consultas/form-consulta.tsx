"use client";

import { useState, useTransition, type FormEvent } from "react";
import { abrirConsulta } from "@/app/(portal)/consultas/acciones";
import { largo, LARGO_MAXIMO, MINIMO_APERTURA, validarTexto } from "@/lib/consultas/formato";
import { ERRORES_CONSULTA, TEXTOS } from "@/lib/consultas/textos";

type Herramienta = { id: number; nombre: string };

// Formulario para abrir una consulta ("Nueva consulta"). Al enviar, lleva al
// chat. (Desde el rediseño, el inicio tiene un enlace y no el formulario.)
export function FormConsulta({ herramientas }: { herramientas: Herramienta[] }) {
  return <Campos herramientas={herramientas} />;
}

function Campos({ herramientas }: { herramientas: Herramienta[] }) {
  // Campos controlados: si algo falla, lo escrito no se pierde.
  const [herramienta, setHerramienta] = useState("");
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const n = largo(texto);

  // Se envía "a mano" (onSubmit + transición), no con <form action>:
  // así React no resetea el formulario al terminar (regla de CLAUDE.md).
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problema = validarTexto(texto, MINIMO_APERTURA);
    if (problema) {
      setError(ERRORES_CONSULTA[problema]);
      return;
    }
    setError(null);
    iniciar(async () => {
      // Si sale bien, la acción lleva directo al chat de la consulta nueva.
      const r = await abrirConsulta(herramienta ? Number(herramienta) : null, texto);
      if (r?.error) setError(r.error);
    });
  };

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div>
        <label htmlFor="consulta-herramienta" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaHerramienta}
        </label>
        <select
          id="consulta-herramienta"
          className="campo max-w-sm"
          value={herramienta}
          onChange={(e) => setHerramienta(e.target.value)}
        >
          <option value="">{TEXTOS.ningunaHerramienta}</option>
          {herramientas.map((h) => (
            <option key={h.id} value={h.id}>
              {h.nombre}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="consulta-texto" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaPrimerMensaje}
        </label>
        <p id="consulta-aviso" className="aviso aviso-atencion mb-2 max-w-2xl text-sm">
          {TEXTOS.aviso}
        </p>
        <textarea
          id="consulta-texto"
          rows={4}
          className="campo max-w-2xl"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (error) setError(null); // el aviso de error se va apenas corrige
          }}
          aria-describedby="consulta-aviso consulta-ayuda"
          aria-invalid={error ? true : undefined}
        />
        <p id="consulta-ayuda" className="mt-1.5 flex max-w-2xl justify-between gap-4 text-sm text-gris">
          <span>{TEXTOS.ayudaPrimerMensaje}</span>
          <span className={n > LARGO_MAXIMO ? "font-semibold text-error" : undefined}>
            {n}/{LARGO_MAXIMO}
          </span>
        </p>
      </div>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <button type="submit" className="boton min-h-11" disabled={enviando}>
        {enviando ? TEXTOS.enviando : TEXTOS.enviarConsulta}
      </button>
    </form>
  );
}
