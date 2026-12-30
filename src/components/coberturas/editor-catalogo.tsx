"use client";

import { useState, useTransition, type FormEvent } from "react";
import { guardarDrogueria } from "@/app/(portal)/coberturas/acciones";
import type { Catalogo } from "@/lib/coberturas";
import { TEXTOS } from "@/lib/coberturas/textos";

// Un nombre del catálogo de droguerías: editable en el lugar. Con id null es el formulario de alta.
function FilaCatalogo({ item }: { item: Catalogo | null }) {
  const [nombre, setNombre] = useState(item?.nombre ?? "");
  const [activo, setActivo] = useState(item?.activo ?? true);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const idCampo = `cob-drogueria-${item?.id ?? "nueva"}`;
  const hayCambios = item === null || nombre !== item.nombre || activo !== item.activo;

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setMensaje(null);
    iniciar(async () => {
      const r = await guardarDrogueria(item?.id ?? null, nombre, activo);
      if (r?.error) {
        setError(r.error);
        return;
      }
      setError(null);
      setMensaje(TEXTOS.guardado);
      if (item === null) setNombre("");
    });
  };

  return (
    <form onSubmit={enviar} className="py-3" noValidate>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor={idCampo} className="sr-only">
          {item ? `${TEXTOS.campoNombre}: ${item.nombre}` : TEXTOS.nuevaDrogueria}
        </label>
        <input
          id={idCampo}
          className="campo max-w-xs flex-1"
          maxLength={80}
          placeholder={item ? undefined : TEXTOS.nuevaDrogueria}
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
            setError(null);
            setMensaje(null);
          }}
        />
        {item && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-oscuro"
              checked={activo}
              onChange={(e) => {
                setActivo(e.target.checked);
                setMensaje(null);
              }}
            />
            {TEXTOS.campoActivo}
          </label>
        )}
        <button type="submit" className="boton-sec" disabled={guardando || !hayCambios || nombre.trim() === ""}>
          {guardando ? TEXTOS.guardando : item ? TEXTOS.guardar : TEXTOS.agregar}
        </button>
      </div>
      <div role="status" className="mt-1 min-h-5 text-sm">
        {mensaje && <span className="font-semibold text-ok">{mensaje}</span>}
        {error && <span className="font-semibold text-error">{error}</span>}
      </div>
    </form>
  );
}

export function EditorCatalogo({ items }: { items: Catalogo[] }) {
  return (
    <div>
      {items.length === 0 && <p className="mb-2 text-sm text-gris">{TEXTOS.catalogoVacio}</p>}
      <div className="divide-y divide-linea-suave">
        {items.map((i) => (
          <FilaCatalogo key={i.id} item={i} />
        ))}
      </div>
      <div className="mt-2 border-t border-linea-suave">
        <FilaCatalogo item={null} />
      </div>
    </div>
  );
}
