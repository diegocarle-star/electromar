"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";

// `sinFoco`: cuando el foco lo lleva el campo que tiene el error.
export type Aviso = { tipo: "ok" | "error"; texto: string; escrito?: string; sinFoco?: boolean };

export function CajaAviso({ aviso }: { aviso: Aviso | null }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aviso && !aviso.sinFoco) caja.current?.focus();
  }, [aviso]);

  return (
    <div aria-live="polite">
      {aviso && (
        <div
          ref={caja}
          tabIndex={-1}
          role={aviso.tipo === "error" ? "alert" : "status"}
          className={`aviso ${aviso.tipo === "error" ? "aviso-error" : "aviso-ok"}`}
        >
          <p>{aviso.texto}</p>
          {aviso.escrito && <p className="mt-1 [overflow-wrap:anywhere]">{T.escribiste(aviso.escrito)}</p>}
        </div>
      )}
    </div>
  );
}

const Anunciar = createContext<(aviso: Aviso) => void>(() => {});
export const useAnunciar = () => useContext(Anunciar);

// El resultado de actuar sobre un pedido va ARRIBA de la lista: al refrescar, la
// tarjeta puede desaparecer (ya resuelta) y el mensaje no puede irse con ella.
export function ZonaResultado({ children }: { children: React.ReactNode }) {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  return (
    <Anunciar.Provider value={setAviso}>
      <div className="space-y-6">
        <CajaAviso aviso={aviso} />
        {children}
      </div>
    </Anunciar.Provider>
  );
}
