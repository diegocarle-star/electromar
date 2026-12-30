"use client";

import { useEffect } from "react";
import { useRefrescoSeguro } from "@/components/sesion/use-refresco-seguro";

// El recibo se abre en otra pestaña. Cuando la persona vuelve a esta, se
// vuelve a pedir la lista al servidor para que el recibo pase de "Nuevo" a
// "Visto" sin tener que recargar a mano.
export function RefrescarAlVolver() {
  const refrescar = useRefrescoSeguro();
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible") refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [refrescar]);
  return null;
}
