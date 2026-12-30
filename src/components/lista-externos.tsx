"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { EstadoAdmin } from "@/app/(portal)/admin/acciones";
import { crearExternoAccion, guardarExternoAccion } from "@/app/(portal)/admin/usuarios/externos-acciones";
import { Desplegable } from "@/components/desplegable";
import type { ExternoItem } from "@/lib/admin";
import { TEXTOS_EXTERNOS } from "@/lib/externos/textos";
import { LARGO_EXTERNO_MAX } from "@/lib/externos/validaciones";

function FilaExterno({
  externo,
  cantidadUsuarios,
  alListo,
}: {
  externo: ExternoItem;
  cantidadUsuarios: number;
  alListo: (mensaje: string | null) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(externo.nombre);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const enviarRenombre = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setError(null);
    alListo(null);
    iniciar(async () => {
      const r: EstadoAdmin = await guardarExternoAccion({}, datos);
      if (r.ok) {
        setEditando(false);
        alListo("Organización externa actualizada.");
      } else {
        setError(r.error ?? "No se pudo guardar.");
      }
    });
  };

  const alternarActivo = () => {
    const datos = new FormData();
    datos.set("id", String(externo.id));
    datos.set("nombre", externo.nombre);
    datos.set("activo", externo.activo ? "false" : "true");
    setError(null);
    alListo(null);
    iniciar(async () => {
      const r = await guardarExternoAccion({}, datos);
      if (r.ok) {
        alListo(externo.activo ? "Organización desactivada." : "Organización activada.");
      } else {
        setError(r.error ?? "No se pudo cambiar el estado.");
      }
    });
  };

  return (
    <li className="py-3">
      {editando ? (
        <form onSubmit={enviarRenombre} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={externo.id} />
          <input type="hidden" name="activo" value={externo.activo ? "true" : "false"} />
          <label htmlFor={`externo-nombre-${externo.id}`} className="sr-only">
            Nombre de {externo.nombre}
          </label>
          <input
            id={`externo-nombre-${externo.id}`}
            name="nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
            maxLength={LARGO_EXTERNO_MAX}
            autoFocus
            className="campo min-w-0 flex-1 sm:max-w-sm"
          />
          <button type="submit" className="boton" disabled={pendiente}>
            {TEXTOS_EXTERNOS.adminExternoGuardar}
          </button>
          <button
            type="button"
            className="boton-sec"
            onClick={() => {
              setEditando(false);
              setNombre(externo.nombre);
              setError(null);
            }}
            disabled={pendiente}
          >
            {TEXTOS_EXTERNOS.cancelar}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <span className="font-semibold text-tinta">{externo.nombre}</span>
            <span
              className={`ml-2 rounded-chico px-2 py-0.5 text-xs font-semibold ${
                externo.activo ? "bg-papel text-ok border border-linea" : "bg-superficie-2 text-gris border border-linea-suave"
              }`}
            >
              {externo.activo ? "Activa" : "Inactiva"}
            </span>
            <span className="ml-2 text-sm text-gris">
              {cantidadUsuarios === 0
                ? "Sin cuentas externas"
                : cantidadUsuarios === 1
                  ? "1 cuenta externa"
                  : `${cantidadUsuarios} cuentas externas`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => {
                setNombre(externo.nombre);
                setError(null);
                setEditando(true);
              }}
              className="font-semibold text-bordo underline-offset-4 hover:underline"
              disabled={pendiente}
            >
              {TEXTOS_EXTERNOS.adminExternoRenombrar}
            </button>
            <button
              type="button"
              onClick={alternarActivo}
              className="font-semibold text-oscuro underline-offset-4 hover:underline"
              disabled={pendiente}
            >
              {externo.activo ? TEXTOS_EXTERNOS.adminExternoDesactivar : TEXTOS_EXTERNOS.adminExternoActivar}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="aviso aviso-error mt-2 text-sm">
          {error}
        </p>
      )}
    </li>
  );
}

export function ListaExternos({
  externos,
  cuentasPorExterno,
}: {
  externos: ExternoItem[];
  cuentasPorExterno: Record<number, number>;
}) {
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const crear = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setErrorNuevo(null);
    setAviso(null);
    iniciar(async () => {
      const r = await crearExternoAccion({}, datos);
      if (r.ok) {
        setNuevoNombre("");
        setAviso("Organización externa creada.");
      } else {
        setErrorNuevo(r.error ?? "No se pudo crear la organización.");
      }
    });
  };

  return (
    <section aria-labelledby="externos-titulo">
      <h3 id="externos-titulo" className="sr-only">
        {TEXTOS_EXTERNOS.adminExternosTitulo}
      </h3>
      <Desplegable
        titulo={TEXTOS_EXTERNOS.adminExternosTitulo}
        resumen={
          externos.length === 1
            ? "1 organización"
            : `${externos.length} organizaciones`
        }
      >
        <div className="p-5 sm:p-6">
          <p className="text-sm text-gris">{TEXTOS_EXTERNOS.adminExternosAyuda}</p>

          {aviso && (
            <p role="status" className="aviso aviso-ok mt-4 text-sm">
              {aviso}
            </p>
          )}

          {externos.length === 0 ? (
            <p className="mt-4 text-sm text-gris">Todavía no hay organizaciones externas cargadas.</p>
          ) : (
            <ul className="mt-4 divide-y divide-linea-suave">
              {externos.map((ext) => (
                <FilaExterno
                  key={ext.id}
                  externo={ext}
                  cantidadUsuarios={cuentasPorExterno[ext.id] ?? 0}
                  alListo={setAviso}
                />
              ))}
            </ul>
          )}

          <form onSubmit={crear} className="mt-5 border-t border-linea-suave pt-4">
            <label htmlFor="externo-nuevo-nombre" className="mb-1.5 block text-sm font-semibold text-oscuro">
              {TEXTOS_EXTERNOS.adminExternoNuevo}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="externo-nuevo-nombre"
                name="nombre"
                value={nuevoNombre}
                onChange={(e) => {
                  setNuevoNombre(e.target.value);
                  if (errorNuevo) setErrorNuevo(null);
                }}
                placeholder="Ej.: OSFOT"
                maxLength={LARGO_EXTERNO_MAX}
                required
                className="campo min-w-0 flex-1 sm:max-w-sm"
              />
              <button type="submit" className="boton" disabled={pendiente}>
                {pendiente ? "Agregando…" : TEXTOS_EXTERNOS.adminExternoAgregar}
              </button>
            </div>
            {errorNuevo && (
              <p role="alert" className="aviso aviso-error mt-3 text-sm">
                {errorNuevo}
              </p>
            )}
          </form>
        </div>
      </Desplegable>
    </section>
  );
}
