"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { guardarEfemeride } from "@/app/(portal)/admin/novedades/acciones";
import { diasDelMes } from "@/lib/novedades/fechas";
import { largo, LIMITES, validarEfemeride } from "@/lib/novedades/validar";

export const NOMBRES_MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

type Datos = { dia: number; mes: number; titulo: string; descripcion: string; enlace: string; activa: boolean };

// Selector de día y mes (sin año). Si el mes cambia y el día ya no existe,
// se acomoda al último día de ese mes (31/3 -> abril: 30).
export function DiaMes({
  idBase,
  dia,
  mes,
  onCambio,
  etiquetas = true,
}: {
  idBase: string;
  dia: number;
  mes: number;
  onCambio: (dia: number, mes: number) => void;
  etiquetas?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      <div>
        <label htmlFor={`${idBase}-dia`} className={etiquetas ? "mb-1.5 block text-sm font-semibold" : "sr-only"}>
          Día
        </label>
        <select
          id={`${idBase}-dia`}
          className="campo w-24"
          value={dia}
          onChange={(e) => onCambio(Number(e.target.value), mes)}
        >
          {Array.from({ length: diasDelMes(mes) }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${idBase}-mes`} className={etiquetas ? "mb-1.5 block text-sm font-semibold" : "sr-only"}>
          Mes
        </label>
        <select
          id={`${idBase}-mes`}
          className="campo w-40"
          value={mes}
          onChange={(e) => {
            const m = Number(e.target.value);
            onCambio(Math.min(dia, diasDelMes(m)), m);
          }}
        >
          {NOMBRES_MESES.map((n, i) => (
            <option key={n} value={i + 1}>
              {n}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

// Alta o edición de una efeméride. Campos controlados + onSubmit.
export function FormEfemeride({ id, inicial }: { id?: number; inicial?: Datos }) {
  const [d, setD] = useState<Datos>(
    inicial ?? { dia: 1, mes: 1, titulo: "", descripcion: "", enlace: "", activa: true },
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const cambiar = (parcial: Partial<Datos>) => {
    setD((x) => ({ ...x, ...parcial }));
    if (error) setError(null);
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const v = validarEfemeride(d);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setError(null);
    iniciar(async () => {
      const r = await guardarEfemeride(id ?? null, d);
      if (r?.error) setError(r.error);
    });
  };

  return (
    <form onSubmit={enviar} className="max-w-2xl space-y-5" noValidate>
      <DiaMes idBase="efe" dia={d.dia} mes={d.mes} onCambio={(dia, mes) => cambiar({ dia, mes })} />

      <div>
        <label htmlFor="efe-titulo" className="mb-1.5 block text-sm font-semibold">
          Título
        </label>
        <input id="efe-titulo" className="campo" value={d.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} />
      </div>

      <div>
        <label htmlFor="efe-descripcion" className="mb-1.5 block text-sm font-semibold">
          Descripción (opcional)
        </label>
        <textarea
          id="efe-descripcion"
          rows={3}
          className="campo"
          value={d.descripcion}
          onChange={(e) => cambiar({ descripcion: e.target.value })}
          aria-describedby="efe-descripcion-ayuda"
        />
        <p id="efe-descripcion-ayuda" className="mt-1.5 text-right text-sm text-gris">
          {largo(d.descripcion)}/{LIMITES.descripcionMax}
        </p>
      </div>

      <div>
        <label htmlFor="efe-enlace" className="mb-1.5 block text-sm font-semibold">
          Enlace (opcional, por ejemplo la publicación de Instagram)
        </label>
        <input
          id="efe-enlace"
          type="url"
          inputMode="url"
          className="campo"
          placeholder="https://"
          value={d.enlace}
          onChange={(e) => cambiar({ enlace: e.target.value })}
        />
      </div>

      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="h-4 w-4 accent-oscuro"
          checked={d.activa}
          onChange={(e) => cambiar({ activa: e.target.checked })}
        />
        Activa (se muestra en el portal)
      </label>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="boton min-h-11" disabled={guardando}>
          {guardando ? "Guardando…" : id ? "Guardar cambios" : "Agregar efeméride"}
        </button>
        {id && (
          <Link
            href="/admin/novedades?ver=efemerides"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-bordo underline-offset-4 hover:underline"
          >
            Cancelar
          </Link>
        )}
      </div>
    </form>
  );
}
