"use client";

import { useRef } from "react";
import { tamanoLegible } from "@/lib/coberturas/adjuntos";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import { LIMITES_FORMULARIO } from "@/lib/coberturas/formularios/validar";
import type { ArchivoPedidoElegido } from "@/components/coberturas/pedidos/subir-adjunto-pedido";

export type ArchivoDeLaCarga = { clave: string; elegido: ArchivoPedidoElegido; subido: boolean };

// Los archivos del formulario: dos botones (cámara del celular y galería o
// PDF), cada uno con su propio input. Sin "capture" en el de archivos, así
// también se puede elegir un PDF.
export function SelectorArchivos({
  archivos,
  error,
  avisos,
  deshabilitado,
  alAgregar,
  alQuitar,
  titulo = T.archivosTitulo,
  ayuda = T.archivosAyuda,
}: {
  archivos: readonly ArchivoDeLaCarga[];
  error: string | null;
  avisos: readonly string[];
  deshabilitado: boolean;
  alAgregar: (archivos: File[]) => void;
  alQuitar: (clave: string) => void;
  // Otros módulos (Inasistencias) reutilizan el selector con sus propios textos.
  titulo?: string;
  ayuda?: string;
}) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const alElegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    alAgregar(Array.from(e.target.files ?? []));
    e.target.value = "";
  };
  const llena = archivos.length >= LIMITES_FORMULARIO.archivosMax;
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-semibold">{titulo}</h4>
        <p className="text-sm text-gris">{ayuda}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton-sec" disabled={deshabilitado || llena} onClick={() => camara.current?.click()}>
          {T.sacarFoto}
        </button>
        <button type="button" className="boton-sec" disabled={deshabilitado || llena} onClick={() => galeria.current?.click()}>
          {T.elegirArchivo}
        </button>
        <input ref={camara} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={alElegir} />
        <input ref={galeria} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={alElegir} />
      </div>
      {archivos.length > 0 && (
        <ul className="divide-y divide-linea-suave text-sm">
          {archivos.map((a) => (
            <li key={a.clave} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="[overflow-wrap:anywhere]">
                {a.elegido.nombre} <span className="text-gris">({tamanoLegible(a.elegido.archivo.size)})</span>
                {a.subido && <span className="ml-2 text-xs font-semibold text-ok">{T.yaSubido}</span>}
              </span>
              <button type="button" className="boton-sec chico" disabled={deshabilitado} onClick={() => alQuitar(a.clave)} aria-label={`${T.quitarArchivo}: ${a.elegido.nombre}`}>
                {T.quitarArchivo}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite" className="space-y-1">
        {avisos.map((aviso) => (
          <p key={aviso} className="text-sm font-semibold text-error">{aviso}</p>
        ))}
        {error && <p className="text-sm font-semibold text-error">{error}</p>}
      </div>
    </div>
  );
}
