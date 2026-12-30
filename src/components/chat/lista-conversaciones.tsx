import Link from "next/link";
import type { ReactNode } from "react";
import { fechaParaLista } from "@/lib/chat/dias";

export type FilaConversacion = {
  id: number;
  href: string;
  titulo: string; // "#12 · Planilla de facturas"
  subtitulo?: string | null; // para los admins: quién y de qué área
  extracto: string; // el último mensaje, en una línea
  fechaIso: string; // del último mensaje
  noLeido: boolean;
  etiqueta?: ReactNode; // el estado
};

// Lista de conversaciones (Consultas y, más adelante, otras): una fila por
// conversación, con el último mensaje, la hora corta, el punto de "sin leer"
// y la etiqueta de estado. La abierta queda marcada.
export function ListaConversaciones({
  filas,
  seleccionadaId,
  textoSinLeer,
}: {
  filas: FilaConversacion[];
  seleccionadaId: number | null;
  textoSinLeer: string;
}) {
  const ahora = new Date();
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {filas.map((f) => {
        const seleccionada = f.id === seleccionadaId;
        return (
          <li key={f.id} className="border-b border-linea-suave last:border-b-0">
            <Link
              href={f.href}
              aria-current={seleccionada ? "page" : undefined}
              className={`block px-4 py-3 hover:bg-superficie-2 ${seleccionada ? "bg-verde-suave hover:bg-verde-suave" : ""}`}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className={`min-w-0 truncate text-tinta ${f.noLeido ? "font-bold" : "font-semibold"}`}>{f.titulo}</span>
                <time dateTime={f.fechaIso} className={`shrink-0 text-xs ${f.noLeido ? "font-bold text-bordo" : "text-gris"}`}>
                  {fechaParaLista(f.fechaIso, ahora)}
                </time>
              </span>
              {f.subtitulo && <span className="mt-0.5 block truncate text-sm text-gris">{f.subtitulo}</span>}
              <span className="mt-1 flex items-center gap-2">
                <span className={`min-w-0 flex-1 truncate text-sm ${f.noLeido ? "font-semibold text-tinta" : "text-gris"}`}>
                  {f.extracto}
                </span>
                {f.noLeido && (
                  <>
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-bordo" />
                    <span className="sr-only">{textoSinLeer}</span>
                  </>
                )}
              </span>
              {f.etiqueta && <span className="mt-1.5 flex flex-wrap items-center gap-2">{f.etiqueta}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
