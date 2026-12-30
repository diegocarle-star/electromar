"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type MouseEvent } from "react";
import { marcarAvisoLeido, marcarAvisosLeidos } from "@/app/(portal)/novedades/acciones";
import { TEXTOS } from "@/lib/novedades/textos";

// Piezas del navegador para "leído" en Notificaciones del día (27/11): una
// notificación se lee abriéndola, y entonces sale de la tarjeta y de la campana.

// Una fila que lleva a algún lado. Al tocarla, primero se guarda la clave y
// después se navega (así, al volver, ya no está). Si guardar falla, navega
// igual: lo importante es llegar a la tarea. Con Ctrl/Cmd/rueda (otra pestaña)
// no se intercepta. Los enlaces externos se abren en otra pestaña y la clave
// se guarda en segundo plano.
export function EnlaceLeible({
  clave,
  href,
  externo = false,
  className,
  children,
}: {
  clave: string;
  href: string;
  externo?: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();

  if (externo) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        onClick={() => iniciar(async () => void (await marcarAvisoLeido(clave)))}
      >
        {children}
      </a>
    );
  }

  const abrir = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    iniciar(async () => {
      await marcarAvisoLeido(clave);
      router.push(href);
    });
  };

  return (
    <Link href={href} className={className} onClick={abrir}>
      {children}
    </Link>
  );
}

// Para las filas que no llevan a ningún lado (cumpleaños, efeméride sin enlace).
export function BotonMarcarLeida({ clave, sobre }: { clave: string; sobre: string }) {
  const [error, setError] = useState(false);
  const [guardando, iniciar] = useTransition();
  return (
    <button
      type="button"
      className="noti-marcar enlace-accion"
      disabled={guardando}
      onClick={() =>
        iniciar(async () => {
          const r = await marcarAvisoLeido(clave);
          setError(Boolean(r.error));
        })
      }
    >
      {guardando ? TEXTOS.marcando : error ? TEXTOS.errorMarcarLeida : TEXTOS.marcarLeida}
      <span className="sr-only">: {sobre}</span>
    </button>
  );
}

// "Marcar todas como leídas": solo las que tienen clave (tareas, cumpleaños y
// efemérides). Comunicados, consultas y mensajes se leen abriéndolos.
export function BotonMarcarTodas({ claves }: { claves: string[] }) {
  const [error, setError] = useState(false);
  const [guardando, iniciar] = useTransition();
  if (claves.length === 0) return null;
  return (
    <button
      type="button"
      className="hoy-marcar-todas"
      disabled={guardando}
      onClick={() =>
        iniciar(async () => {
          const r = await marcarAvisosLeidos(claves);
          setError(Boolean(r.error));
        })
      }
    >
      {guardando ? TEXTOS.marcando : error ? TEXTOS.errorMarcarLeida : TEXTOS.marcarTodas}
    </button>
  );
}
