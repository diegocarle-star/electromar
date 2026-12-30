"use client";

import Link from "next/link";
import { useState } from "react";
import { fechaCorta } from "@/lib/novedades/fechas";
import { ajusteTexto, diasTexto, estadoIngreso, filtrarPorNombre, personasSinIngreso, saldoTexto, sinNumeros } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { PersonaVacaciones } from "@/lib/vacaciones/tipos";

function Fila({ persona: { perfilId, nombre, saldo } }: { persona: PersonaVacaciones }) {
  const ingreso = estadoIngreso(saldo.fechaIngreso, saldo.anio);
  const negativo = (saldo.disponible ?? 0) < 0;
  return (
    <tr>
      <th scope="row" className="font-semibold">
        {nombre}
        {saldo.convenio && <span className="block text-xs font-normal text-gris">{T.convenioTitulo}</span>}
      </th>
      <td>{saldo.fechaIngreso ? fechaCorta(saldo.fechaIngreso) : <span className="font-semibold text-bordo">{T.faltaCargar}</span>}</td>
      <td className="tabular-nums">{ingreso === "futuro" ? T.noIngreso : saldo.corresponden === null ? "—" : diasTexto(saldo.corresponden)}</td>
      <td className="tabular-nums">{saldo.ajustes === 0 ? "—" : ajusteTexto(saldo.ajustes)}</td>
      <td className="tabular-nums">{diasTexto(saldo.aprobados)}</td>
      <td className={`font-semibold tabular-nums ${negativo ? "text-error" : ""}`}>
        {sinNumeros(saldo) || saldo.disponible === null ? "—" : saldoTexto(saldo.disponible)}
      </td>
      <td>
        <Link
          href={`/admin/vacaciones/personas/${perfilId}?anio=${saldo.anio}`}
          className="enlace-accion font-semibold text-bordo underline-offset-4 hover:underline"
          aria-label={T.verFichaDe(nombre)}
        >
          {T.verFicha}
        </Link>
      </td>
    </tr>
  );
}

// El buscador filtra acá mismo: el nombre no viaja en la URL.
export function ListaPersonas({ personas }: { personas: PersonaVacaciones[] }) {
  const [buscado, setBuscado] = useState("");
  const visibles = filtrarPorNombre(personas, buscado);
  const faltan = personasSinIngreso(personas);

  if (personas.length === 0) return <p className="panel text-sm text-gris">{T.sinPersonas}</p>;
  return (
    <div className="space-y-4">
      {faltan > 0 && <p className="aviso aviso-atencion">{T.faltanIngresos(faltan)}</p>}
      <div>
        <label htmlFor="vac-buscar" className="mb-1.5 block text-sm font-semibold">
          {T.buscar}
        </label>
        <input id="vac-buscar" type="search" autoComplete="off" className="campo min-h-11 w-full max-w-sm" value={buscado} onChange={(e) => setBuscado(e.target.value)} />
      </div>
      {visibles.length === 0 ? (
        <p role="status" className="panel text-sm text-gris">
          {T.sinCoincidencias}
        </p>
      ) : (
        <div className="tabla-contenedor">
          <table className="min-w-[46rem] w-full text-left text-sm">
            <caption className="sr-only">{T.captionPersonas}</caption>
            <thead>
              <tr>
                <th scope="col">{T.persona}</th>
                <th scope="col">{T.ingreso}</th>
                <th scope="col">{T.colCorresponden}</th>
                <th scope="col">{T.colAjustes}</th>
                <th scope="col">{T.tomados}</th>
                <th scope="col">{T.colSaldo}</th>
                <th scope="col">
                  <span className="sr-only">{T.verFicha}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((p) => (
                <Fila key={p.perfilId} persona={p} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
