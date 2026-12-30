"use client";

import { useState, useTransition } from "react";
import { asignarRecibo, quitarRecibo } from "@/app/(portal)/recibos/cargar/acciones";
import type { Empleado, ReciboCarga } from "@/lib/recibos-carga";
import { tamanoLegible } from "./archivo";

// Paso 3: revisar a quién corresponde cada archivo. Mientras la carga es un
// borrador se puede cambiar la persona o quitar el archivo. La base no deja
// que dos archivos de una misma carga sean de la misma persona.
export function TablaRevision({
  recibos,
  empleados,
  editable,
}: {
  recibos: ReciboCarga[];
  empleados: Empleado[]; // todos (para mostrar el nombre aunque esté inactivo)
  editable: boolean;
}) {
  const nombreDe = new Map(empleados.map((e) => [e.id, e.nombre]));
  const asignadoA = new Map(recibos.filter((r) => r.perfilId).map((r) => [r.perfilId as string, r.id]));
  const activos = empleados.filter((e) => e.activo);

  if (recibos.length === 0) {
    return (
      <div className="rounded-medio border border-dashed border-linea bg-superficie px-6 py-8">
        <p className="text-gris">Todavía no hay archivos en esta carga.</p>
      </div>
    );
  }

  return (
    <div className="tabla-contenedor">
      <table className="w-full min-w-[42rem] text-left">
        <thead>
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">Archivo</th>
            <th scope="col" className="px-3 py-3 font-semibold">Persona</th>
            <th scope="col" className="px-3 py-3 font-semibold">Estado</th>
            <th scope="col" className="px-5 py-3"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {recibos.map((r) => (
            <Fila
              key={r.id}
              recibo={r}
              editable={editable}
              activos={activos}
              nombre={r.perfilId ? nombreDe.get(r.perfilId) ?? "Usuario inactivo" : null}
              ocupadoPorOtro={(id) => asignadoA.has(id) && asignadoA.get(id) !== r.id}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Fila({
  recibo,
  editable,
  activos,
  nombre,
  ocupadoPorOtro,
}: {
  recibo: ReciboCarga;
  editable: boolean;
  activos: Empleado[];
  nombre: string | null;
  ocupadoPorOtro: (id: string) => boolean;
}) {
  const [pendiente, empezar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const asignado = recibo.perfilId !== null;
  const etiqueta = `el archivo ${recibo.nombreOriginal}`;

  const cambiar = (valor: string) =>
    empezar(async () => {
      setError(null);
      const r = await asignarRecibo(recibo.id, valor === "" ? null : valor);
      if (r.error) setError(r.error);
    });

  const quitar = () =>
    empezar(async () => {
      setError(null);
      const r = await quitarRecibo(recibo.id);
      if (r.error) {
        setError(r.error);
        setConfirmando(false);
      }
    });

  return (
    <tr className={`align-top ${pendiente ? "opacity-60" : ""}`}>
      <td className="px-5 py-4">
        <span className="block break-all font-semibold text-tinta">{recibo.nombreOriginal}</span>
        <span className="text-sm text-gris">{tamanoLegible(recibo.tamano)}</span>
      </td>
      <td className="px-3 py-4">
        {editable ? (
          <>
            <label htmlFor={`persona-${recibo.id}`} className="sr-only">
              Persona para {etiqueta}
            </label>
            <select
              id={`persona-${recibo.id}`}
              value={recibo.perfilId ?? ""}
              disabled={pendiente}
              onChange={(e) => cambiar(e.target.value)}
              className="campo min-w-[13rem] py-2"
            >
              <option value="">Sin asignar</option>
              {activos.map((e) => (
                <option key={e.id} value={e.id} disabled={ocupadoPorOtro(e.id)}>
                  {e.nombre} ({e.usuario}){ocupadoPorOtro(e.id) ? " · ya tiene recibo" : ""}
                </option>
              ))}
              {/* Si estaba asignado a alguien que después se desactivó, se sigue viendo. */}
              {recibo.perfilId && !activos.some((e) => e.id === recibo.perfilId) && (
                <option value={recibo.perfilId}>{nombre} (inactivo)</option>
              )}
            </select>
          </>
        ) : (
          <span>{nombre ?? <span className="text-gris">Sin asignar</span>}</span>
        )}
        {error && (
          <p role="alert" className="mt-1.5 text-sm font-semibold text-error">
            {error}
          </p>
        )}
      </td>
      <td className="px-3 py-4">
        {asignado ? (
          <span className="inline-block rounded-chico bg-oscuro px-2 py-0.5 text-sm font-semibold text-white">Asignado</span>
        ) : (
          <span className="inline-block rounded-chico bg-bordo px-2 py-0.5 text-sm font-semibold text-white">
            Para revisar
          </span>
        )}
      </td>
      <td className="px-5 py-4 text-right whitespace-nowrap">
        {/* <a> y no <Link>: Next carga por adelantado los <Link> visibles y eso
            dejaría registradas descargas que nadie hizo. */}
        <a
          href={`/recibos/${recibo.id}/pdf`}
          target="_blank"
          rel="noopener"
          className="font-semibold text-bordo underline-offset-4 hover:underline"
          aria-label={`Ver ${etiqueta}`}
        >
          Ver
        </a>
        {editable &&
          (confirmando ? (
            <span className="ml-4 inline-flex items-center gap-3">
              <button type="button" onClick={quitar} disabled={pendiente} className="cursor-pointer font-semibold text-error underline-offset-4 hover:underline">
                Sí, quitar
              </button>
              <button type="button" onClick={() => setConfirmando(false)} className="cursor-pointer text-gris underline-offset-4 hover:underline">
                Cancelar
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmando(true)}
              disabled={pendiente}
              className="ml-4 cursor-pointer font-semibold text-gris underline-offset-4 hover:underline"
              aria-label={`Quitar ${etiqueta}`}
            >
              Quitar
            </button>
          ))}
      </td>
    </tr>
  );
}
