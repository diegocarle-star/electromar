"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { agregarCertificadoAdmin } from "@/app/(portal)/admin/inasistencias/acciones";
import { agregarCertificado } from "@/app/(portal)/mi-jornada/inasistencias/acciones";
import { SelectorArchivos } from "@/components/coberturas/formularios/selector-archivos";
import { TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { ArchivoRpc } from "@/lib/inasistencias/tipos";
import { useCertificados } from "./use-certificados";

// Agregar certificado a un aviso que ya existe (el dueño o un administrador).
// Los archivos suben al apretar el botón; si uno falla, lo escrito no se pierde.
export function SubirCertificado({
  id,
  quienSubeId,
  comoAdmin,
  etiqueta = T.agregarCertificado,
  colapsable = false,
  agregar,
  textos = { mostrar: T.mostrarCertificado, subir: T.subirCertificado, ayuda: T.archivosAyuda },
}: {
  id: number;
  quienSubeId: string;
  comoAdmin: boolean;
  etiqueta?: string;
  // Cerrado muestra solo un botón; al abrirlo, el foco va al selector.
  colapsable?: boolean;
  // Otro módulo (permisos por horas) reutiliza la subida con su acción y sus textos.
  agregar?: (id: number, archivos: ArchivoRpc[]) => Promise<{ error?: string }>;
  textos?: { mostrar: string; subir: string; ayuda: string };
}) {
  const router = useRouter();
  const cert = useCertificados(quienSubeId);
  const [error, setError] = useState<string | null>(null);
  const [fase, setFase] = useState<"subiendo" | "enviando" | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [abierto, setAbierto] = useState(!colapsable);
  const caja = useRef<HTMLDivElement>(null);
  const abridor = useRef<HTMLButtonElement>(null);
  const volvio = useRef(false);

  useEffect(() => {
    if (colapsable && abierto) caja.current?.focus();
    else if (volvio.current) abridor.current?.focus();
    volvio.current = false;
  }, [colapsable, abierto]);

  const enviar = () => {
    setError(null);
    if (cert.archivos.length === 0) return setError(T.sinArchivosElegidos);
    iniciar(async () => {
      if (await cert.sesionVencidaEnNavegador()) return setError(T.sesionVencida);
      setFase("subiendo");
      const subidos = await cert.subirTodo();
      if (!subidos) {
        setFase(null);
        return setError((await cert.sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorSubida);
      }
      setFase("enviando");
      try {
        const guardar = agregar ?? (comoAdmin ? agregarCertificadoAdmin : agregarCertificado);
        const r = await guardar(id, subidos);
        if (r?.error) {
          setError(r.error);
          if (/archivo/i.test(r.error)) cert.olvidarSubidos();
        } else {
          cert.vaciar();
          router.refresh();
          if (colapsable) {
            volvio.current = true;
            setAbierto(false);
          }
        }
      } catch {
        setError((await cert.sesionVencidaEnNavegador()) ? T.sesionVencida : T.errorEnvio);
      } finally {
        setFase(null);
      }
    });
  };

  if (!abierto) {
    return (
      <button ref={abridor} type="button" className="boton-sec min-h-11" onClick={() => setAbierto(true)}>
        {textos.mostrar}
      </button>
    );
  }

  return (
    <div ref={caja} tabIndex={-1} className={colapsable ? "panel space-y-3" : "space-y-3"}>
      <SelectorArchivos
        archivos={cert.archivos}
        error={null}
        avisos={cert.avisos}
        deshabilitado={ocupado}
        alAgregar={(f) => void cert.agregarArchivos(f)}
        alQuitar={cert.quitarArchivo}
        titulo={etiqueta}
        ayuda={textos.ayuda}
      />
      <div aria-live="polite">
        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>
      <button type="button" className="boton min-h-11" disabled={ocupado || cert.archivos.length === 0} onClick={enviar}>
        {fase === "subiendo" ? T.subiendo : ocupado ? T.enviando : textos.subir}
      </button>
      {colapsable && (
        <button
          type="button"
          className="boton-sec ml-3 min-h-11"
          disabled={ocupado}
          onClick={() => {
            volvio.current = true;
            setAbierto(false);
          }}
        >
          {T.ocultarCertificado}
        </button>
      )}
    </div>
  );
}
