"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { crearTareas } from "@/app/(portal)/admin/tareas/acciones";
import { EMPRESAS, NOMBRE_EMPRESA, SIN_EMPRESA, TEXTOS } from "@/lib/tareas/textos";
import { largo, LIMITES, validarNuevaTarea } from "@/lib/tareas/validar";

type Persona = { id: string; nombre: string; usuario: string };
type DatosNuevaTarea = Parameters<typeof crearTareas>[0];
type Accion = (datos: DatosNuevaTarea) => Promise<{ error?: string } | void>;

// Alta de tareas: una por cada persona elegida. Campos controlados +
// onSubmit + startTransition (con <form action> React resetearía las casillas).
// `minimo` ("AAAA-MM-DDTHH:MM", hora de Argentina) viene armado del servidor.
// `accion` es crearTareas (admins) o crearTareasAsignadas (quien asigna sin ser
// admin); `volverA` es a dónde lleva "Cancelar".
export function FormNuevaTarea({
  personas,
  minimo,
  accion = crearTareas,
  volverA = "/admin/tareas",
}: {
  personas: Persona[];
  minimo: string;
  accion?: Accion;
  volverA?: string;
}) {
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [asignados, setAsignados] = useState<string[]>([]);
  const [vence, setVence] = useState("");
  const [empresa, setEmpresa] = useState(""); // "" = Sin asignar
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const limpiarError = () => error && setError(null);

  const alternar = (id: string, marcada: boolean) => {
    setAsignados((lista) => (marcada ? [...lista, id] : lista.filter((x) => x !== id)));
    limpiarError();
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = { titulo, descripcion, asignados, vence, empresa };
    const v = validarNuevaTarea(datos, new Date());
    if (!v.ok) {
      setError(v.error);
      return;
    }
    setError(null);
    iniciar(async () => {
      const r = await accion(datos);
      if (r?.error) setError(r.error);
    });
  };

  if (personas.length === 0) return <p className="aviso">{TEXTOS.sinPersonas}</p>;

  return (
    <form onSubmit={enviar} className="max-w-2xl space-y-5" noValidate>
      <p className="aviso aviso-atencion">{TEXTOS.privacidad}</p>

      <div>
        <label htmlFor="tarea-titulo" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaTitulo}
        </label>
        <input
          id="tarea-titulo"
          className="campo"
          maxLength={LIMITES.tituloMax}
          value={titulo}
          onChange={(e) => {
            setTitulo(e.target.value);
            limpiarError();
          }}
        />
      </div>

      <div>
        <label htmlFor="tarea-descripcion" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaDescripcion}
        </label>
        <textarea
          id="tarea-descripcion"
          rows={4}
          className="campo"
          value={descripcion}
          onChange={(e) => {
            setDescripcion(e.target.value);
            limpiarError();
          }}
          aria-describedby="tarea-descripcion-ayuda"
        />
        <p id="tarea-descripcion-ayuda" className="mt-1.5 text-right text-sm text-gris">
          {largo(descripcion)}/{LIMITES.descripcionMax}
        </p>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">{TEXTOS.etiquetaPersonas}</legend>
        <p className="mb-2 text-sm text-gris">{TEXTOS.ayudaPersonas}</p>
        <div className="grid gap-1 sm:grid-cols-2">
          {personas.map((p) => (
            <label key={p.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-oscuro"
                checked={asignados.includes(p.id)}
                onChange={(e) => alternar(p.id, e.target.checked)}
              />
              <span>
                {p.nombre} <span className="text-sm text-gris">({p.usuario})</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="tarea-vence" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaPlazo}
        </label>
        <input
          id="tarea-vence"
          type="datetime-local"
          className="campo max-w-xs"
          min={minimo}
          value={vence}
          onChange={(e) => {
            setVence(e.target.value);
            limpiarError();
          }}
        />
      </div>

      <div>
        <label htmlFor="tarea-empresa" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.etiquetaEmpresa}
        </label>
        <select
          id="tarea-empresa"
          className="campo max-w-xs"
          value={empresa}
          onChange={(e) => {
            setEmpresa(e.target.value);
            limpiarError();
          }}
          aria-describedby="tarea-empresa-ayuda"
        >
          <option value="">{SIN_EMPRESA}</option>
          {EMPRESAS.map((e) => (
            <option key={e} value={e}>
              {NOMBRE_EMPRESA[e]}
            </option>
          ))}
        </select>
        <p id="tarea-empresa-ayuda" className="mt-1.5 text-sm text-gris">
          {TEXTOS.ayudaEmpresa}
        </p>
      </div>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="boton min-h-11" disabled={guardando}>
          {guardando ? TEXTOS.guardando : TEXTOS.crear(Math.max(1, asignados.length))}
        </button>
        <Link
          href={volverA}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-bordo underline-offset-4 hover:underline"
        >
          {TEXTOS.cancelar}
        </Link>
      </div>
    </form>
  );
}
