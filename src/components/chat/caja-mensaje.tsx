"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent, type KeyboardEvent } from "react";
import type { EnviarMensaje, TipoChat } from "@/lib/chat/tipos";
import { enterEnvia } from "@/lib/chat/teclas";
import { ERRORES_CHAT, TEXTOS_CHAT } from "@/lib/chat/textos";
import { tamanoLegible } from "@/lib/chat/adjuntos";
import { largo, LARGO_MAXIMO, MINIMO_MENSAJE, validarTexto } from "@/lib/consultas/formato";
import { Icono } from "@/components/marco/icono";
import { elegirArchivo, subirAdjunto, type ArchivoElegido } from "@/components/chat/subir-adjunto";

// Cuadro para escribir, fijo al pie del chat.
// - Crece con el texto hasta unas 6 líneas (después aparece la barra).
// - Con mouse y teclado, Enter envía y Shift+Enter hace un salto de línea;
//   en pantallas táctiles, Enter hace un salto de línea (ver lib/chat/teclas.ts).
// - El mensaje aparece enseguida como "Enviando…" (o "Subiendo…" si lleva un
//   archivo; lo dibuja el panel con useOptimistic). Si falla, se ve el error y
//   el texto y el archivo vuelven a la caja.
// - Clip (F4 de Baltazar): una foto (JPG, PNG, WebP) o un PDF de hasta 4 MB.
//   Se revisa acá por su firma, se sube a Storage con la sesión de quien
//   escribe y recién después se manda el mensaje; la base vuelve a controlar.
// - Recibe cómo enviar por props: lo reusan Consultas y Tareas.
export function CajaMensaje({
  enviar,
  alEnviar,
  aviso,
  chat,
}: {
  enviar: EnviarMensaje;
  alEnviar: (texto: string, adjunto?: { nombre: string; mime: string }) => void; // mensaje optimista (dentro de la transición)
  aviso: string; // aviso fijo sobre qué no escribir
  chat: { tipo: TipoChat; id: number }; // a qué chat va el archivo
}) {
  const [texto, setTexto] = useState("");
  const [elegido, setElegido] = useState<ArchivoElegido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const caja = useRef<HTMLTextAreaElement>(null);
  const selector = useRef<HTMLInputElement>(null);

  // Ajusta el alto al contenido; el máximo lo pone el CSS (max-h).
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`; // +2: el borde
  }, [texto]);

  // La vista previa de una foto ocupa memoria: se libera al cambiarla o al salir.
  useEffect(() => {
    const url = elegido?.vistaPrevia;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [elegido]);

  const n = largo(texto);

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = ""; // así se puede volver a elegir el mismo archivo
    if (!archivo) return;
    const r = await elegirArchivo(archivo);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setElegido(r.elegido);
  };

  const mandar = () => {
    if (enviando) return;
    const problema = validarTexto(texto, MINIMO_MENSAJE);
    // Con un archivo, el texto puede ir vacío.
    if (problema && !(elegido && problema === "texto_vacio")) {
      setError(problema === "texto_largo" ? ERRORES_CHAT.texto_largo : ERRORES_CHAT.texto_vacio);
      return;
    }
    const original = texto;
    const archivo = elegido;
    setError(null);
    iniciar(async () => {
      alEnviar(original, archivo ? { nombre: archivo.nombre, mime: archivo.mime } : undefined);
      setTexto("");
      setElegido(null);
      try {
        let adjunto;
        if (archivo) {
          adjunto = await subirAdjunto(archivo, chat);
          if (!adjunto) throw new Error("subida");
        }
        const r = await enviar(original, adjunto ?? undefined);
        if (!r.error) return;
        setError(r.error);
      } catch (e) {
        setError(e instanceof Error && e.message === "subida" ? ERRORES_CHAT.subida_fallida : ERRORES_CHAT.envio_fallido);
      }
      // Falló: el texto y el archivo vuelven a la caja (salvo que ya haya otra cosa).
      setTexto((actual) => (actual === "" ? original : actual));
      // (La vista previa anterior ya se liberó: se arma otra.)
      if (archivo) {
        setElegido(
          (actual) =>
            actual ?? { ...archivo, vistaPrevia: archivo.vistaPrevia ? URL.createObjectURL(archivo.archivo) : null },
        );
      }
    });
  };

  // onSubmit + transición (no <form action>): regla de CLAUDE.md.
  const alEnviarFormulario = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    mandar();
  };

  const alTeclear = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter") return;
    const conControl = e.ctrlKey || e.metaKey;
    const tactil = matchMedia("(pointer: coarse)").matches;
    if (conControl || enterEnvia({ shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, tactil })) {
      e.preventDefault();
      mandar();
    }
  };

  return (
    <form onSubmit={alEnviarFormulario} noValidate className="shrink-0 border-t border-linea-suave bg-superficie px-3 pt-3 pb-2 sm:px-4">
      {elegido && (
        <div className="mb-2 flex items-center gap-3 rounded-medio border border-linea-suave bg-superficie-2 p-2">
          {elegido.vistaPrevia ? (
            // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), no pasa por el optimizador
            <img src={elegido.vistaPrevia} alt="" className="h-12 w-12 shrink-0 rounded-chico object-cover" />
          ) : (
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-chico bg-tinte-neutro text-bordo" aria-hidden="true">
              <Icono nombre="recibo" />
            </span>
          )}
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate font-semibold text-tinta">{elegido.nombre}</span>
            <span className="block text-gris">{tamanoLegible(elegido.archivo.size)}</span>
          </span>
          <button
            type="button"
            className="enlace-accion shrink-0 px-2 text-sm font-semibold text-bordo underline-offset-4 hover:underline"
            onClick={() => setElegido(null)}
            disabled={enviando}
          >
            {TEXTOS_CHAT.quitarAdjunto}
          </button>
        </div>
      )}
      <label htmlFor="chat-texto" className="sr-only">
        {TEXTOS_CHAT.etiquetaMensaje}
      </label>
      <div className="flex items-end gap-2">
        <input
          ref={selector}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={alElegir}
        />
        <button
          type="button"
          className="marco-icono-btn shrink-0"
          aria-label={TEXTOS_CHAT.adjuntar}
          title={TEXTOS_CHAT.adjuntar}
          disabled={enviando}
          onClick={() => selector.current?.click()}
        >
          <Icono nombre="clip" />
        </button>
        <textarea
          id="chat-texto"
          ref={caja}
          rows={1}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (error) setError(null); // el aviso de error se va apenas corrige
          }}
          onKeyDown={alTeclear}
          className="campo max-h-[9.5rem] min-w-0 flex-1 resize-none overflow-y-auto leading-6"
          aria-describedby="chat-aviso chat-ayuda"
          aria-invalid={error ? true : undefined}
        />
        <button type="submit" className="boton min-h-11 shrink-0" disabled={enviando}>
          {TEXTOS_CHAT.enviar}
        </button>
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-3 text-xs text-gris">
        <p id="chat-aviso">
          {aviso} <span className="solo-puntero-fino">{TEXTOS_CHAT.atajo}</span>
          {elegido && <span className="block">{TEXTOS_CHAT.ayudaAdjunto}</span>}
        </p>
        <p id="chat-ayuda" className="shrink-0">
          <span className={n > LARGO_MAXIMO ? "font-semibold text-error" : undefined}>
            {n}/{LARGO_MAXIMO}
          </span>
        </p>
      </div>
      <div aria-live="polite">{error && <p className="mt-1 text-sm font-semibold text-error">{error}</p>}</div>
    </form>
  );
}
