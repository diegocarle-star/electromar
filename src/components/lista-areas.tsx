"use client";

// Lista de áreas en Usuarios (02/12, docs/PLAN_AREAS.md): renombrar y borrar en
// cada fila (dentro de un desplegable, cerrado por defecto), y agregar una
// nueva al final (siempre a la vista, fuera del desplegable). Los campos son controlados, así que
// se envía con onSubmit + startTransition (con <form action> React resetea el
// formulario y, si el nombre estaba repetido, se perdería lo escrito).
import { useState, useTransition, type FormEvent } from "react";
import { borrarArea, crearArea, renombrarArea } from "@/app/(portal)/admin/usuarios/areas-acciones";
import type { EstadoAdmin } from "@/app/(portal)/admin/acciones";
import type { Opcion } from "@/lib/admin";
import { LARGO_MAX, resumenUso, textoUso } from "@/lib/areas/reglas";
import { TEXTOS_AREAS } from "@/lib/areas/textos";
import { Desplegable } from "@/components/desplegable";

type Accion = (prev: EstadoAdmin, formData: FormData) => Promise<EstadoAdmin>;

// Manda el formulario a la acción; si sale mal, el error queda en `error`.
// `alEnviar` borra el cartel de la acción anterior, para que no quede un
// "Área agregada." al lado de un error nuevo.
function useEnvio(accion: Accion, alTerminar: () => void, alEnviar: () => void) {
  const [pendiente, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    setError(null);
    alEnviar();
    startTransition(async () => {
      const r = await accion({}, datos);
      if (r.ok) alTerminar();
      else setError(r.error ?? TEXTOS_AREAS.errorGenerico);
    });
  };
  return { pendiente, error, setError, enviar };
}

function MensajeError({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="aviso aviso-error mt-3">
      {texto}
    </p>
  );
}

function FilaArea({ area, uso, alListo }: { area: Opcion; uso: string[]; alListo: (texto: string | null) => void }) {
  const [modo, setModo] = useState<"ver" | "renombrar" | "borrar">("ver");
  const [nombre, setNombre] = useState(area.nombre);
  const renombre = useEnvio(renombrarArea, () => {
    setModo("ver");
    alListo(TEXTOS_AREAS.renombrada);
  }, () => alListo(null));
  const borrado = useEnvio(borrarArea, () => alListo(TEXTOS_AREAS.borrada), () => alListo(null));

  const cambiarModo = (m: typeof modo) => {
    renombre.setError(null);
    borrado.setError(null);
    setNombre(area.nombre);
    setModo(m);
  };

  return (
    <li className="py-3">
      {modo === "renombrar" ? (
        <form onSubmit={renombre.enviar} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={area.id} />
          <label htmlFor={`area-${area.id}`} className="sr-only">
            Nuevo nombre de {area.nombre}
          </label>
          <input
            id={`area-${area.id}`}
            name="nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
            maxLength={LARGO_MAX}
            autoFocus
            className="campo min-w-0 flex-1 sm:max-w-sm"
          />
          <button type="submit" className="boton" disabled={renombre.pendiente}>
            {TEXTOS_AREAS.guardar}
          </button>
          <button type="button" className="boton-sec" onClick={() => cambiarModo("ver")} disabled={renombre.pendiente}>
            {TEXTOS_AREAS.cancelar}
          </button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="font-semibold text-tinta">{area.nombre}</span>
          {modo === "ver" && (
            <span className="flex gap-4">
              <button
                type="button"
                className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                onClick={() => cambiarModo("renombrar")}
                aria-label={`${TEXTOS_AREAS.renombrar} ${area.nombre}`}
              >
                {TEXTOS_AREAS.renombrar}
              </button>
              <button
                type="button"
                className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
                onClick={() => cambiarModo("borrar")}
                aria-label={`${TEXTOS_AREAS.borrar} ${area.nombre}`}
              >
                {TEXTOS_AREAS.borrar}
              </button>
            </span>
          )}
        </div>
      )}

      {modo === "borrar" && (
        <form onSubmit={borrado.enviar} className="aviso aviso-atencion mt-3">
          <input type="hidden" name="id" value={area.id} />
          {uso.map((linea) => (
            <p key={linea}>{linea}</p>
          ))}
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="submit" className="boton" disabled={borrado.pendiente}>
              {TEXTOS_AREAS.borrarArea}
            </button>
            <button type="button" className="boton-sec" onClick={() => cambiarModo("ver")} disabled={borrado.pendiente}>
              {TEXTOS_AREAS.cancelar}
            </button>
          </div>
        </form>
      )}

      <MensajeError texto={renombre.error ?? borrado.error} />
    </li>
  );
}

export function ListaAreas({
  areas,
  areasDePersonas,
  herramientasConArea,
}: {
  areas: Opcion[];
  areasDePersonas: number[][];
  herramientasConArea: { nombre: string; areaId: number | null }[];
}) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [nueva, setNueva] = useState("");
  // La lista arranca cerrada; al agregar un área se abre para que se vea.
  const [listaAbierta, setListaAbierta] = useState(false);
  const alta = useEnvio(crearArea, () => {
    setNueva("");
    setAviso(TEXTOS_AREAS.creada);
    setListaAbierta(true);
  }, () => setAviso(null));

  return (
    <section className="panel" aria-labelledby="areas">
      <h3 id="areas" className="text-xl font-semibold text-oscuro">
        {TEXTOS_AREAS.titulo}
      </h3>
      <p className="mt-1 text-gris">{TEXTOS_AREAS.bajada}</p>

      {aviso && (
        <p role="status" className="aviso aviso-ok mt-4">
          {aviso}
        </p>
      )}

      {areas.length === 0 ? (
        <p className="mt-4 text-gris">{TEXTOS_AREAS.vacia}</p>
      ) : (
        <div className="mt-4">
          <Desplegable
            titulo={TEXTOS_AREAS.listaTitulo}
            resumen={TEXTOS_AREAS.cuantas(areas.length)}
            abierto={listaAbierta}
            alCambiar={setListaAbierta}
          >
            <ul className="divide-y divide-linea-suave">
              {areas.map((a) => (
                <FilaArea
                  key={a.id}
                  area={a}
                  uso={textoUso(resumenUso(a.id, areasDePersonas, herramientasConArea))}
                  alListo={setAviso}
                />
              ))}
            </ul>
          </Desplegable>
        </div>
      )}

      <form onSubmit={alta.enviar} className="mt-6 border-t border-linea-suave pt-5">
        <label htmlFor="nueva-area" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS_AREAS.nuevaEtiqueta}
        </label>
        <div className="flex flex-wrap gap-3">
          <input
            id="nueva-area"
            name="nombre"
            value={nueva}
            onChange={(e) => setNueva(e.target.value)}
            required
            maxLength={LARGO_MAX}
            className="campo min-w-0 flex-1 sm:max-w-sm"
          />
          <button type="submit" className="boton" disabled={alta.pendiente}>
            {TEXTOS_AREAS.agregar}
          </button>
        </div>
        <MensajeError texto={alta.error} />
      </form>
    </section>
  );
}
