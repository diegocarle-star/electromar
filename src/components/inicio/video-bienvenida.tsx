"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/marco/icono";
import { CLAVE_VISTA, TEXTOS } from "@/lib/bienvenida/textos";

function yaLaVio(): boolean {
  try {
    return localStorage.getItem(CLAVE_VISTA) === "1";
  } catch {
    return false; // sin almacenamiento (modo privado estricto): se muestra
  }
}

function marcarVista() {
  try {
    localStorage.setItem(CLAVE_VISTA, "1");
  } catch {
    // Sin almacenamiento no se puede recordar: no pasa nada grave.
  }
}

// Ventana con el video de bienvenida. Se abre sola la primera vez que alguien
// llega al inicio en este navegador, o cuando la pide desde el menú de su
// cuenta (`?intro=1`). <dialog> con showModal: el foco queda adentro, Escape
// la cierra y lo de atrás no se puede usar mientras está abierta.
export function VideoBienvenida({ pedido }: { pedido: boolean }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const router = useRouter();

  useEffect(() => {
    // Se decide en el navegador (después de montar): el servidor no sabe qué
    // hay guardado acá.
    if (!pedido && yaLaVio()) return;
    const d = dialogo.current;
    if (!d || d.open) return;
    d.showModal();
    // Arranca solo y en silencio, salvo con "reducir movimiento".
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reducir) video.current?.play().catch(() => {});
  }, [pedido]);

  // Corre siempre que se cierra: con los botones o con Escape.
  function alCerrar() {
    video.current?.pause();
    marcarVista();
    if (pedido) router.replace("/", { scroll: false });
  }

  return (
    <dialog
      ref={dialogo}
      className="bienvenida"
      aria-labelledby="bienvenida-titulo"
      aria-describedby="bienvenida-texto"
      onClose={alCerrar}
    >
      <div className="bienvenida-cab">
        <h2 id="bienvenida-titulo" className="subtitulo">
          {TEXTOS.titulo}
        </h2>
        <button
          type="button"
          className="marco-icono-btn"
          aria-label={TEXTOS.cerrar}
          onClick={() => dialogo.current?.close()}
        >
          <Icono nombre="cerrar" />
        </button>
      </div>

      <video
        ref={video}
        className="bienvenida-video"
        src="/intro/bienvenida.mp4"
        poster="/intro/bienvenida-poster.png"
        muted
        playsInline
        controls
        preload="metadata"
        aria-label={TEXTOS.titulo}
      />
      <p id="bienvenida-texto" className="sr-only">
        {TEXTOS.transcripcion}
      </p>

      <div className="bienvenida-pie">
        <p className="text-sm text-gris">{TEXTOS.volverAVer}</p>
        <button type="button" className="boton" onClick={() => dialogo.current?.close()}>
          {TEXTOS.empezar}
        </button>
      </div>
    </dialog>
  );
}
