"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { crearUsuariosEnLote, type EstadoLote, type ResultadoLote } from "@/app/(portal)/admin/acciones";
import { armarLote, MAXIMO_LOTE, type FilaLote } from "@/lib/alta-lote";
import { Casillas } from "@/components/form-usuario";
import type { Opcion } from "@/lib/admin";

const usuarios = (n: number) => `${n} ${n === 1 ? "usuario" : "usuarios"}`;

// Nombre arriba y usuario abajo, en una sola celda: así la tabla entra en el celular.
function Persona({ nombre, usuario }: { nombre: string; usuario: string }) {
  return (
    <td>
      <span className="block font-semibold text-tinta">{nombre}</span>
      <span className="block text-sm text-gris">{usuario || "Sin usuario"}</span>
    </td>
  );
}

function VistaPrevia({ filas }: { filas: FilaLote[] }) {
  return (
    <div className="tabla-contenedor">
      <table className="w-full border-collapse text-left [overflow-wrap:anywhere]">
        <caption className="sr-only">Vista previa de las cuentas</caption>
        <thead>
          <tr>
            <th scope="col">Persona y usuario</th>
            <th scope="col">Estado</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => (
            <tr key={`${i}-${f.nombre}`} className="align-top">
              <Persona nombre={f.nombre} usuario={f.usuario} />
              <td className="text-sm">
                {f.problema ? (
                  <span className="font-semibold text-error">{f.problema} No se crea.</span>
                ) : (
                  <span className="text-ok">Se crea</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ResultadoAlta({ resultados }: { resultados: ResultadoLote[] }) {
  const [aviso, setAviso] = useState("");
  const creados = resultados.filter((r) => r.clave);
  const tabla = [
    "Persona\tUsuario\tContraseña provisoria",
    ...creados.map((r) => `${r.nombre}\t${r.usuario}\t${r.clave}`),
  ].join("\n");

  async function copiar() {
    try {
      await navigator.clipboard.writeText(tabla);
      setAviso("Copiada. Pegala en una planilla o en un mensaje para cada persona.");
    } catch {
      setAviso("No se pudo copiar. Seleccioná la tabla con el mouse y copiala a mano.");
    }
  }

  return (
    <div className="space-y-6">
      <p role="status" className="aviso aviso-ok">
        Se crearon {creados.length} de {resultados.length}. Cada persona tiene que cambiar la contraseña la primera vez
        que entra.
      </p>
      <p className="aviso aviso-atencion">
        Copiá las contraseñas ahora: no se vuelven a mostrar. Si alguna se pierde, ponele una nueva desde “Editar” a
        esa persona.
      </p>

      <div className="tabla-contenedor">
        <table className="w-full border-collapse text-left [overflow-wrap:anywhere]">
          <caption className="sr-only">Cuentas creadas y sus contraseñas provisorias</caption>
          <thead>
            <tr>
              <th scope="col">Persona y usuario</th>
              <th scope="col">Contraseña provisoria</th>
            </tr>
          </thead>
          <tbody>
            {resultados.map((r, i) => (
              <tr key={`${i}-${r.usuario}`} className="align-top">
                <Persona nombre={r.nombre} usuario={r.usuario} />
                <td>
                  {r.clave ? (
                    <span className="font-mono text-sm whitespace-nowrap select-all sm:text-base">{r.clave}</span>
                  ) : (
                    <span className="text-sm font-semibold text-error">No se creó: {r.error}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="boton" onClick={copiar} disabled={creados.length === 0}>
          Copiar la tabla
        </button>
        <Link href="/admin/usuarios" className="boton-sec">
          Volver a usuarios
        </Link>
      </div>
      <p aria-live="polite" className="text-sm text-gris">
        {aviso}
      </p>
    </div>
  );
}

export function FormAltaLote({
  areas,
  herramientas,
  existentes,
  nombresExistentes,
}: {
  areas: Opcion[];
  herramientas: Opcion[];
  existentes: string[];
  nombresExistentes: string[];
}) {
  const [estado, accion, enviando] = useActionState<EstadoLote, FormData>(crearUsuariosEnLote, {});
  const [texto, setTexto] = useState("");
  const lote = armarLote(texto, existentes, nombresExistentes);
  const aCrear = lote.filas.filter((f) => f.problema === null).length;

  if (estado.resultados) return <ResultadoAlta resultados={estado.resultados} />;

  return (
    <form action={accion} className="space-y-6">
      <div>
        <label htmlFor="nombres" className="mb-1.5 block text-sm font-semibold">
          Nombre y apellido de cada persona
        </label>
        <textarea
          id="nombres"
          name="nombres"
          required
          rows={10}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          spellCheck={false}
          className="campo"
          aria-describedby="ayuda-nombres"
        />
        <p id="ayuda-nombres" className="mt-1.5 text-sm text-gris">
          Una persona por renglón, como en la planilla (el título de la columna se saltea). Hasta {MAXIMO_LOTE} por
          vez. El usuario se arma como nombre.apellido.
        </p>
      </div>

      {lote.filas.length > 0 && <VistaPrevia filas={lote.filas} />}

      <Casillas titulo="Áreas" campo="areas" opciones={areas} marcadas={[]} vacio="Todavía no hay áreas cargadas." />
      <Casillas
        titulo="Herramientas que pueden usar"
        campo="herramientas"
        opciones={herramientas}
        marcadas={[]}
        vacio="Todavía no hay herramientas cargadas."
      />
      <p className="text-sm text-gris">
        Las áreas y herramientas que marques se les dan a todos. Se crean como usuarios comunes: los permisos
        especiales (administrador, datos de afiliados, carga de recibos) se dan después, persona por persona.
      </p>

      <div aria-live="polite">
        {lote.demasiados && (
          <p className="text-sm font-semibold text-error">
            Son más de {MAXIMO_LOTE} personas. Partí la lista en tandas.
          </p>
        )}
        {estado.error && <p className="text-sm font-semibold text-error">{estado.error}</p>}
      </div>

      <button type="submit" className="boton" disabled={enviando || aCrear === 0 || lote.demasiados}>
        {enviando ? `Creando ${usuarios(aCrear)}…` : `Crear ${usuarios(aCrear)}`}
      </button>
    </form>
  );
}
