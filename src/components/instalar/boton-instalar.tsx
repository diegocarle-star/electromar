"use client";

import { useId, useRef } from "react";
import { TEXTOS } from "@/lib/instalar/textos";
import { Icono } from "@/components/marco/icono";
import { useInstalacion } from "./usar-instalacion";

// Ícono "Compartir" de iOS (cuadrado con flecha hacia arriba), para el paso 1.
function IconoCompartir() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="inline-block align-text-bottom text-bordo"
    >
      <path d="M12 15V3M8.5 6.5 12 3l3.5 3.5M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" />
    </svg>
  );
}

// "boton": botón bordó (login). "enlace": ítem del menú de la cuenta.
// "secundario": botón neutro, para la franja del inicio.
type Variante = "boton" | "secundario" | "enlace";

const CLASES: Record<Variante, string> = {
  boton: "boton",
  secundario: "boton-sec",
  enlace: "marco-menu-op",
};

// Se muestra solo si el portal se puede instalar en este dispositivo.
// Con el aviso del navegador (Chrome, Edge, Android) instala directo; en
// iPhone, iPad y Safari de Mac no hay aviso: abre las instrucciones.
export function BotonInstalar({
  variante = "boton",
  alPulsar,
  alCerrarPasos,
}: {
  variante?: Variante;
  alPulsar?: () => void;
  // Al cerrarse la ventana de pasos (para devolver el foco donde corresponda).
  alCerrarPasos?: () => void;
}) {
  const { como, montado, instalar } = useInstalacion();
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  if (!montado || como === "nada") return null;

  const pasos = como === "safari-mac" ? TEXTOS.pasosSafariMac : TEXTOS.pasosIos;
  const titulo = como === "safari-mac" ? TEXTOS.dialogoTituloMac : TEXTOS.dialogoTituloIos;

  function pulsar() {
    alPulsar?.();
    if (como === "nativo") void instalar();
    else dialogo.current?.showModal();
  }

  return (
    <>
      <button type="button" className={CLASES[variante]} onClick={pulsar}>
        {variante === "enlace" && <Icono nombre="descargar" />}
        {TEXTOS.boton}
      </button>

      {como !== "nativo" && (
        // <dialog> con showModal, como el video de bienvenida: foco adentro y Escape cierra.
        <dialog ref={dialogo} className="bienvenida instalar-dialogo" aria-labelledby={idTitulo} onClose={alCerrarPasos}>
          <div className="bienvenida-cab">
            <h2 id={idTitulo} className="subtitulo">
              {titulo}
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
          <ol className="instalar-pasos">
            {pasos.map((paso, i) => (
              <li key={paso}>
                {paso}
                {i === 0 && como === "ios" && (
                  <>
                    {" "}
                    <IconoCompartir />
                  </>
                )}
              </li>
            ))}
          </ol>
          <div className="bienvenida-pie justify-end">
            <button type="button" className="boton" onClick={() => dialogo.current?.close()}>
              {TEXTOS.entendido}
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
