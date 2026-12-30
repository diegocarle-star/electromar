"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { responderAviso } from "@/app/(portal)/avisos-directos/acciones";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { MAX_ARCHIVOS_RESPUESTA } from "@/lib/avisos-directos/archivos";
import { errorTrasEditar } from "@/lib/avisos-directos/pantalla";
import { ERRORES_AVISOS_DIRECTOS as E, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { MensajeAviso } from "@/lib/avisos-directos/tipos";
import { LIMITES_AVISOS_DIRECTOS } from "@/lib/avisos-directos/validar";
import { fechaHoraLargaAR } from "@/lib/tareas/tiempo";
import { ArchivosAviso } from "./archivos-aviso";
import { useBorrador } from "./borradores";
import { useArchivos } from "./use-archivos";
import { useEnvio } from "./use-envio";

// Las respuestas y la caja para contestar. Si el aviso deja de admitir respuestas
// mientras se escribe, lo escrito sigue a la vista.
export function Conversacion({
  id,
  quienSubeId,
  mensajes,
  puedeResponder,
}: {
  id: number;
  quienSubeId: string;
  mensajes: readonly MensajeAviso[];
  puedeResponder: boolean;
}) {
  const borrador = useBorrador(id);
  const [texto, setTexto] = useState(borrador.inicial);
  const escribir = (nuevo: string) => {
    setTexto(nuevo);
    borrador.guardar(nuevo);
  };
  const archivos = useArchivos(quienSubeId, MAX_ARCHIVOS_RESPUESTA, T.topeArchivosRespuesta);
  const { error, setError, ocupado, enviar } = useEnvio();
  const hayEscrito = texto !== "" || archivos.cantidad > 0;
  const textoError = useRef<HTMLParagraphElement>(null);
  // Al escribir o adjuntar se va el "respuesta vacía".
  const corregir = () => setError(errorTrasEditar(error, "respuesta"));

  // Si tras un error desaparece el botón enfocado, el foco va al error.
  useEffect(() => {
    if (error && document.activeElement === document.body) textoError.current?.focus();
  }, [error, puedeResponder]);

  const responder = (e: FormEvent) => {
    e.preventDefault();
    if (ocupado || archivos.preparando) return;
    if (texto.trim() === "" && archivos.cantidad === 0) return setError(E.respuesta_vacia);
    enviar(
      () => archivos.subirY((subidos) => responderAviso(id, { texto, archivos: subidos })),
      () => {
        escribir("");
        archivos.vaciar();
      },
    );
  };

  return (
    <section aria-labelledby="avd-conversacion" className="avd-charla">
      <h3 id="avd-conversacion" className="subtitulo">
        {T.conversacion}
      </h3>
      {mensajes.length === 0 ? (
        <p className="text-sm text-gris">{T.sinMensajes}</p>
      ) : (
        <ul className="space-y-3">
          {mensajes.map((m) => (
            <li key={m.id} className="avd-globo space-y-1" data-mio={m.autorId === quienSubeId}>
              <p className="text-xs text-gris">
                <span className="font-semibold">{m.autorNombre}</span> · {fechaHoraLargaAR(m.creadoEn)}
              </p>
              {m.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
              <ArchivosAviso archivos={m.archivos} />
            </li>
          ))}
        </ul>
      )}

      {(puedeResponder || hayEscrito) && (
        <form onSubmit={responder} className="space-y-3" noValidate>
          {!puedeResponder && <p className="aviso aviso-atencion">{T.noSePuedeResponder}</p>}
          <div>
            <label htmlFor="avd-respuesta" className="mb-1.5 block text-sm font-semibold">
              {T.tuRespuesta}
            </label>
            <textarea
              id="avd-respuesta"
              rows={3}
              className="campo"
              maxLength={LIMITES_AVISOS_DIRECTOS.respuestaMax}
              value={texto}
              readOnly={!puedeResponder || ocupado}
              onChange={(e) => { escribir(e.target.value); corregir(); }}
            />
          </div>
          <SelectorArchivos
            archivos={archivos.paraElegir}
            error={null}
            avisos={archivos.avisos}
            deshabilitado={ocupado || !puedeResponder}
            alAgregar={(f) => { corregir(); archivos.agregar(f); }}
            alQuitar={archivos.quitar}
            titulo={T.archivos}
            ayuda={T.ayudaArchivosRespuesta}
          />
          {archivos.preparando && (
            <p role="status" className="text-sm text-gris">
              {T.preparando}
            </p>
          )}
          {puedeResponder && (
            <button type="submit" className="boton-sec min-h-11 aria-disabled:opacity-55" aria-disabled={ocupado || archivos.preparando}>
              {ocupado ? T.enviando : T.responder}
            </button>
          )}
        </form>
      )}

      <div aria-live="polite">
        {error && (
          <p ref={textoError} tabIndex={-1} role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
