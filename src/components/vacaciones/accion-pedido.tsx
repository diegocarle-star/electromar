"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { motivoPerdido } from "@/lib/vacaciones/pantalla";
import type { ResultadoVacaciones } from "@/lib/vacaciones/servidor";
import { ERRORES_VACACIONES, TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import { LIMITES_VACACIONES } from "@/lib/vacaciones/validar";
import { useAnunciar } from "./resultado";
import { useEnvio } from "./use-envio";

type Accion = (motivo: string) => Promise<ResultadoVacaciones>;

export type Confirmable = {
  boton: string;
  claseBoton: string;
  pregunta: string;
  confirmar: string;
  motivo: "no" | "opcional" | "obligatorio";
  accion: Accion;
  exito: string;
};

// Las acciones sobre un pedido: un botón de un solo paso (`directa`, opcional) y
// otra que pide confirmación y, a veces, motivo. Comparten el candado de envío.
export function AccionPedido({
  id,
  persona,
  directa,
  confirmable: c,
}: {
  id: number;
  persona?: string | null; // para decir de quién es el resultado (listas de administración)
  directa?: { boton: string; accion: Accion; exito: string };
  confirmable: Confirmable;
}) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [falta, setFalta] = useState(false);
  const caja = useRef<HTMLFormElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const abridor = useRef<HTMLButtonElement>(null);
  const volvio = useRef(false);
  const anunciar = useAnunciar();
  const { enviando, enviar } = useEnvio();
  // Para el aviso al desaparecer: lo último escrito y si el envío propio ya lo explica.
  const escrito = useRef({ abierto: false, motivo: "" });
  const envioPropio = useRef(false);
  const delPedido = (texto: string) => (persona ? T.resultadoDe(persona, texto) : texto);
  const alDesaparecer = useRef(() => {});

  useEffect(() => {
    escrito.current = { abierto, motivo };
    alDesaparecer.current = () => {
      const perdido = motivoPerdido({ ...escrito.current, envioPropio: envioPropio.current });
      if (perdido) anunciar({ tipo: "error", texto: delPedido(ERRORES_VACACIONES.transicion_invalida), escrito: perdido });
    };
  });
  // La tarjeta puede irse sola: otro administrador la resolvió (o el dueño la
  // canceló) y el timbre refrescó la pantalla mientras se escribía.
  useEffect(() => () => alDesaparecer.current(), []);

  useEffect(() => {
    if (abierto) (campo.current ?? caja.current)?.focus();
    else if (volvio.current) abridor.current?.focus();
    volvio.current = false;
  }, [abierto]);

  const mandar = (accion: Accion, exito: string, texto: string) => {
    // Mientras sale (y si sale bien), que la tarjeta desaparezca es lo esperado.
    envioPropio.current = true;
    enviar(
      () => accion(texto),
      (error) => {
        anunciar(
          error ? { tipo: "error", texto: delPedido(error), escrito: texto.trim() || undefined } : { tipo: "ok", texto: delPedido(exito) },
        );
        if (error) envioPropio.current = false;
        else setAbierto(false);
      },
    );
  };

  const confirmar = (e: FormEvent) => {
    e.preventDefault();
    if (c.motivo === "obligatorio" && motivo.trim() === "") {
      setFalta(true);
      return campo.current?.focus();
    }
    setFalta(false);
    mandar(c.accion, c.exito, motivo);
  };

  if (!abierto) {
    return (
      <div className="flex flex-wrap gap-3">
        {directa && (
          <button type="button" className="boton min-h-11" disabled={enviando} onClick={() => mandar(directa.accion, directa.exito, "")}>
            {enviando ? T.guardando : directa.boton}
          </button>
        )}
        <button ref={abridor} type="button" className={c.claseBoton} disabled={enviando} onClick={() => {
            envioPropio.current = false;
            setAbierto(true);
          }}>
          {c.boton}
        </button>
      </div>
    );
  }

  return (
    <form ref={caja} tabIndex={-1} noValidate onSubmit={confirmar} aria-label={c.boton} className="aviso aviso-atencion space-y-3">
      <p>{c.pregunta}</p>
      {c.motivo !== "no" && (
        <div>
          <label htmlFor={`vac-motivo-${id}`} className="mb-1.5 block text-sm font-semibold">
            {c.motivo === "obligatorio" ? T.motivoObligatorio : T.motivoOpcional}
          </label>
          <textarea
            id={`vac-motivo-${id}`}
            ref={campo}
            rows={3}
            maxLength={LIMITES_VACACIONES.motivoMax}
            className="campo"
            aria-invalid={falta}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
          />
          {falta && (
            <p role="alert" className="mt-1 text-sm font-semibold text-error">
              {ERRORES_VACACIONES.motivo_obligatorio}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton min-h-11" disabled={enviando}>
          {enviando ? T.guardando : c.confirmar}
        </button>
        <button
          type="button"
          className="boton-sec min-h-11"
          disabled={enviando}
          onClick={() => {
            volvio.current = true;
            setFalta(false);
            setAbierto(false);
          }}
        >
          {T.volver}
        </button>
      </div>
    </form>
  );
}
