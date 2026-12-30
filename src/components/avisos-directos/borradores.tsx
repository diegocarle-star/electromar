"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

// Con la lista al lado es fácil pasar a otro aviso con una respuesta a medio
// escribir. El texto se guarda acá, en la memoria de la pantalla: nunca en el
// navegador ni en la dirección (pueden ser datos de salud). Se va al salir.
const Borradores = createContext<Map<number, string> | null>(null);

export function ConBorradores({ children }: { children: ReactNode }) {
  const [mapa] = useState(() => new Map<number, string>());
  return <Borradores value={mapa}>{children}</Borradores>;
}

export function useBorrador(id: number) {
  const mapa = useContext(Borradores);
  return {
    inicial: mapa?.get(id) ?? "",
    guardar: (texto: string) => {
      if (texto) mapa?.set(id, texto);
      else mapa?.delete(id);
    },
  };
}
