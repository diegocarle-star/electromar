"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icono } from "@/components/marco/icono";
import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { Destinatario, TipoAviso } from "@/lib/avisos-directos/tipos";
import { FormAviso } from "./form-aviso";

// El botón "Nuevo aviso" y su panel. <dialog> con showModal: el foco queda adentro
// y Escape cierra. Con algo escrito, antes de cerrar pregunta. Si el navegador lo
// cierra igual, lo escrito sigue ahí al volver a abrir.
export function PanelNuevo({
  destinatarios,
  quienSubeId,
  seccion,
  alEnviar,
}: {
  destinatarios: readonly Destinatario[];
  quienSubeId: string;
  seccion: TipoAviso | "";
  alEnviar: (tipo: TipoAviso) => void;
}) {
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  // Cada `numero` es un formulario en blanco.
  const [vuelta, setVuelta] = useState<{ numero: number; tipo: TipoAviso | "" }>({ numero: 0, tipo: "" });
  const [form, setForm] = useState({ escrito: false, ocupado: false });
  const [pregunta, setPregunta] = useState(false);

  useEffect(() => {
    if (pregunta) seguir.current?.focus();
  }, [pregunta]);

  const enBlanco = (tipo: TipoAviso | "") => {
    setVuelta((v) => ({ numero: v.numero + 1, tipo }));
    setForm({ escrito: false, ocupado: false });
    setPregunta(false);
  };
  const abrir = () => {
    if (!form.escrito) enBlanco(seccion);
    dialogo.current?.showModal();
  };
  const pedirCierre = () => {
    if (form.ocupado) return;
    if (form.escrito) setPregunta(true);
    else dialogo.current?.close();
  };
  const descartar = () => {
    dialogo.current?.close();
    enBlanco("");
  };

  return (
    <>
      <button type="button" className="boton min-h-11 shrink-0" onClick={abrir}>
        <Icono nombre="mas" className="h-[18px] w-[18px]" />
        {T.nuevo}
      </button>
      <dialog
        ref={dialogo}
        className="avd-panel"
        aria-labelledby="avd-nuevo-titulo"
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return; // el de elegir archivos también avisa "cancel"
          e.preventDefault();
          pedirCierre();
        }}
        onClose={() => setPregunta(false)}
      >
        <div className="avd-panel-cab">
          <h2 id="avd-nuevo-titulo" className="titulo">
            {T.nuevo}
          </h2>
          <button type="button" className="marco-icono-btn" aria-label={T.cerrarNuevo} onClick={pedirCierre}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        {vuelta.numero > 0 && (
          <FormAviso
            key={vuelta.numero}
            tipoInicial={vuelta.tipo}
            quienSubeId={quienSubeId}
            destinatarios={destinatarios}
            alCambiar={setForm}
            alCancelar={pedirCierre}
            alEnviado={(id, tipo) => {
              dialogo.current?.close();
              enBlanco("");
              alEnviar(tipo);
              router.push(id ? `/avisos-directos/${id}` : "/avisos-directos", { scroll: false });
            }}
            pregunta={
              pregunta && (
                <div role="group" aria-labelledby="avd-descartar" className="space-y-3">
                  <p id="avd-descartar" className="text-sm font-semibold">
                    {T.descartar}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button ref={seguir} type="button" className="boton min-h-11" onClick={() => setPregunta(false)}>
                      {T.seguir}
                    </button>
                    <button type="button" className="boton-sec min-h-11" onClick={descartar}>
                      {T.siDescartar}
                    </button>
                  </div>
                </div>
              )
            }
          />
        )}
      </dialog>
    </>
  );
}
