import Link from "next/link";
import { TEXTOS } from "@/lib/tareas/textos";

// "Abrir chat" de una fila de tareas, con el aviso de mensaje nuevo. El aviso
// es un punto y también texto (no solo color). Va fuera del enlace que lleva
// al detalle: un enlace dentro de otro no es válido.
export function AccesoChat({ tareaId, titulo, ruta, nuevo }: { tareaId: number; titulo: string; ruta: string; nuevo: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      {nuevo && (
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-bordo">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-bordo" />
          {TEXTOS.mensajeNuevo}
        </span>
      )}
      <Link href={`${ruta}/${tareaId}#conversacion`} className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
        {TEXTOS.abrirChat}
        <span className="sr-only">: {titulo}</span>
      </Link>
    </span>
  );
}
