"use client";

import { useEffect, useRef } from "react";
import { marcarLeido } from "@/app/(portal)/avisos-directos/acciones";
import { hayQueMarcarLeido } from "@/lib/avisos-directos/pantalla";
import { sesionVencidaEnNavegador } from "@/lib/avisos-directos/subir";

// Da por leída la novedad solo cuando la pantalla se ve de verdad: al abrir, cada
// vez que cambia `novedadEn` y al volver a la pestaña. La hora va tal como vino.
export function MarcarLeido({ id, novedadEn }: { id: number; novedadEn: string | null }) {
  const enviada = useRef<string | null>(null);

  useEffect(() => {
    const intentar = async () => {
      const visible = document.visibilityState === "visible";
      if (!hayQueMarcarLeido({ novedadEn, visible, enviada: enviada.current })) return;
      enviada.current = novedadEn;
      try {
        // Con la sesión vencida la acción redirigiría y se perdería lo escrito.
        if (!(await sesionVencidaEnNavegador()) && !(await marcarLeido(id, novedadEn)).error) return;
      } catch {
        // Sin red: se reintenta al volver a la pestaña.
      }
      enviada.current = null;
    };
    void intentar();
    document.addEventListener("visibilitychange", intentar);
    return () => document.removeEventListener("visibilitychange", intentar);
  }, [id, novedadEn]);

  return null;
}
