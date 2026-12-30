"use client";

import { useState, useTransition, type FormEvent } from "react";
import { crearComunicado, guardarComunicado } from "@/app/(portal)/admin/novedades/acciones";
import { largo, LIMITES, validarComunicado } from "@/lib/novedades/validar";

type Inicial = {
  titulo: string;
  cuerpo: string;
  enlace: string;
  pideConfirmacion: boolean;
  importante: boolean;
  destacarHasta: string;
};

const VACIO: Inicial = { titulo: "", cuerpo: "", enlace: "", pideConfirmacion: false, importante: false, destacarHasta: "" };

// Crear o editar un BORRADOR de comunicado. Campos controlados, enviado con
// onSubmit + transición (no <form action>), así React no borra lo escrito.
export function FormComunicado({ id, inicial = VACIO }: { id?: number; inicial?: Inicial }) {
  const [d, setD] = useState<Inicial>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const cambiar = <K extends keyof Inicial>(campo: K, valor: Inicial[K]) => {
    setD((x) => ({ ...x, [campo]: valor }));
    if (error) setError(null);
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = validarComunicado(d);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setError(null);
    iniciar(async () => {
      // Si sale bien, la acción lleva a la página del comunicado.
      const r = id ? await guardarComunicado(id, d) : await crearComunicado(d);
      if (r?.error) setError(r.error);
    });
  };

  const nCuerpo = largo(d.cuerpo);

  return (
    <form onSubmit={enviar} className="max-w-2xl space-y-5" noValidate>
      <div>
        <label htmlFor="com-titulo" className="mb-1.5 block text-sm font-semibold">
          Título
        </label>
        <input
          id="com-titulo"
          className="campo"
          value={d.titulo}
          maxLength={LIMITES.tituloMax + 20}
          onChange={(e) => cambiar("titulo", e.target.value)}
          aria-describedby="com-titulo-ayuda"
        />
        <p id="com-titulo-ayuda" className="mt-1.5 text-sm text-gris">
          Entre 3 y 120 caracteres, en una línea.
        </p>
      </div>

      <div>
        <label htmlFor="com-cuerpo" className="mb-1.5 block text-sm font-semibold">
          Texto
        </label>
        <textarea
          id="com-cuerpo"
          rows={9}
          className="campo"
          value={d.cuerpo}
          onChange={(e) => cambiar("cuerpo", e.target.value)}
          aria-describedby="com-cuerpo-ayuda"
        />
        <p id="com-cuerpo-ayuda" className="mt-1.5 flex justify-between gap-4 text-sm text-gris">
          <span>Texto plano. Para separar párrafos, dejá una línea en blanco.</span>
          <span className={nCuerpo > LIMITES.cuerpoMax ? "font-semibold text-error" : undefined}>
            {nCuerpo}/{LIMITES.cuerpoMax}
          </span>
        </p>
      </div>

      <div>
        <label htmlFor="com-enlace" className="mb-1.5 block text-sm font-semibold">
          Enlace (opcional)
        </label>
        <input
          id="com-enlace"
          type="url"
          inputMode="url"
          className="campo"
          placeholder="https://"
          value={d.enlace}
          onChange={(e) => cambiar("enlace", e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="com-destacar" className="mb-1.5 block text-sm font-semibold">
          Destacar en “Hoy” hasta (opcional)
        </label>
        <input
          id="com-destacar"
          type="date"
          className="campo max-w-xs"
          value={d.destacarHasta}
          onChange={(e) => cambiar("destacarHasta", e.target.value)}
          aria-describedby="com-destacar-ayuda"
        />
        <p id="com-destacar-ayuda" className="mt-1.5 text-sm text-gris">
          Si lo dejás vacío, aparece en el recuadro “Hoy” del inicio durante 7 días desde que se publica.
        </p>
      </div>

      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="h-4 w-4 accent-oscuro"
          checked={d.pideConfirmacion}
          onChange={(e) => cambiar("pideConfirmacion", e.target.checked)}
        />
        Pedir que cada persona confirme que lo leyó
      </label>

      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="h-4 w-4 accent-oscuro"
          checked={d.importante}
          onChange={(e) => cambiar("importante", e.target.checked)}
        />
        Marcarlo como importante (etiqueta roja y primero en el inicio)
      </label>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <button type="submit" className="boton min-h-11" disabled={guardando}>
        {guardando ? "Guardando…" : id ? "Guardar borrador" : "Crear borrador"}
      </button>
    </form>
  );
}

// "Destacar hasta" de un comunicado publicado (lo único que se puede cambiar).
export function FormDestacado({
  id,
  valor,
  accion,
}: {
  id: number;
  valor: string;
  accion: (id: number, fecha: string) => Promise<{ ok?: boolean; error?: string }>;
}) {
  const [fecha, setFecha] = useState(valor);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [guardando, iniciar] = useTransition();

  const guardar = (valorNuevo: string) => {
    setMensaje(null);
    iniciar(async () => {
      const r = await accion(id, valorNuevo);
      setMensaje(r.error ? { ok: false, texto: r.error } : { ok: true, texto: "Guardado." });
    });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        guardar(fecha);
      }}
      className="space-y-3"
    >
      <label htmlFor="destacado-fecha" className="block text-sm font-semibold">
        Aparece en el recuadro “Hoy” hasta
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <input
          id="destacado-fecha"
          type="date"
          className="campo max-w-xs"
          value={fecha}
          onChange={(e) => {
            setFecha(e.target.value);
            setMensaje(null);
          }}
        />
        <button type="submit" className="boton-sec min-h-11" disabled={guardando || fecha === ""}>
          Cambiar fecha
        </button>
        <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={() => guardar("")}>
          Sacarlo del recuadro ya
        </button>
      </div>
      <div aria-live="polite">
        {mensaje && (
          <p className={`text-sm font-semibold ${mensaje.ok ? "text-ok" : "text-error"}`}>{mensaje.texto}</p>
        )}
      </div>
    </form>
  );
}
