"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { decidirFormulario } from "@/app/(portal)/autorizaciones/acciones";
import { hrefBandeja } from "@/lib/coberturas/formularios/bandeja";
import { CODIGOS_SIN_VUELTA, TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import { LIMITES_FORMULARIO } from "@/lib/coberturas/formularios/validar";

type Modo = "autorizar" | "rechazar" | null;

// Autorizar (con confirmación y la fecha hasta la que vale) o rechazar (con
// motivo obligatorio). Los dos botones quedan fijos abajo, a la vista en el celular.
export function DecidirFormulario({ solicitudId, vence }: { solicitudId: number; vence: string }) {
  const [modo, setModo] = useState<Modo>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sinVuelta, setSinVuelta] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const botonAutorizar = useRef<HTMLButtonElement>(null);
  const botonRechazar = useRef<HTMLButtonElement>(null);
  const confirmarAutorizar = useRef<HTMLButtonElement>(null);
  const campoMotivo = useRef<HTMLTextAreaElement>(null);
  const modoAnterior = useRef<Modo>(null);

  // Los botones cambian de lugar al pasar a confirmar o a rechazar: el foco los sigue
  // (si no, queda en un botón que ya no existe y se pierde la posición con teclado o lector).
  useEffect(() => {
    const anterior = modoAnterior.current;
    modoAnterior.current = modo;
    if (modo === "autorizar") confirmarAutorizar.current?.focus();
    else if (modo === "rechazar") campoMotivo.current?.focus();
    else if (anterior === "autorizar") botonAutorizar.current?.focus();
    else if (anterior === "rechazar") botonRechazar.current?.focus();
  }, [modo]);

  const decidir = (autoriza: boolean) => {
    const largo = motivo.trim().length;
    if (!autoriza && largo < LIMITES_FORMULARIO.motivoMin) return setError(T.motivoCorto);
    if (!autoriza && largo > LIMITES_FORMULARIO.motivoMax) return setError(T.motivoLargo);
    setError(null);
    iniciar(async () => {
      const r = await decidirFormulario(solicitudId, autoriza, autoriza ? null : motivo);
      if (r?.error) {
        setError(r.error);
        setSinVuelta(CODIGOS_SIN_VUELTA.has(r.codigo ?? ""));
      }
    });
  };

  return (
    <div className="sticky bottom-0 z-10 -mx-4 space-y-3 border-t border-linea bg-superficie px-4 py-3 sm:mx-0 sm:rounded-[var(--radius-medio)] sm:border">
      {error && (
        <p role="alert" className="aviso aviso-error">
          {error}{" "}
          {sinVuelta && (
            <Link href={hrefBandeja("pendientes")} prefetch={false} className="font-semibold underline">
              {T.volverALista}
            </Link>
          )}
        </p>
      )}
      {modo === "autorizar" && (
        <div className="space-y-3">
          <p className="text-sm text-tinta">{T.confirmarAutorizar(vence)}</p>
          <div className="flex flex-wrap gap-2">
            <button ref={confirmarAutorizar} type="button" className="boton" disabled={ocupado || sinVuelta} onClick={() => decidir(true)}>
              {ocupado ? T.enviando : T.siAutorizar}
            </button>
            <button type="button" className="boton-sec" disabled={ocupado} onClick={() => setModo(null)}>
              {T.volver}
            </button>
          </div>
        </div>
      )}
      {modo === "rechazar" && (
        <div className="space-y-3">
          <label className="block text-sm font-semibold text-oscuro" htmlFor="motivo-rechazo">
            {T.motivoEtiqueta}
          </label>
          <p className="text-xs text-gris">{T.motivoAyuda}</p>
          <textarea
            ref={campoMotivo}
            id="motivo-rechazo"
            className="campo min-h-24 w-full"
            value={motivo}
            maxLength={LIMITES_FORMULARIO.motivoMax}
            onChange={(e) => setMotivo(e.target.value)}
            required
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton" disabled={ocupado || sinVuelta} onClick={() => decidir(false)}>
              {ocupado ? T.enviando : T.confirmarRechazar}
            </button>
            <button type="button" className="boton-sec" disabled={ocupado} onClick={() => setModo(null)}>
              {T.volver}
            </button>
          </div>
        </div>
      )}
      {modo === null && (
        <div className="grid grid-cols-2 gap-2">
          <button ref={botonAutorizar} type="button" className="boton" onClick={() => setModo("autorizar")}>
            {T.autorizar}
          </button>
          <button ref={botonRechazar} type="button" className="boton-sec" onClick={() => setModo("rechazar")}>
            {T.rechazar}
          </button>
        </div>
      )}
    </div>
  );
}
