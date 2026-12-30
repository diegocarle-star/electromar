"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ResultadoVacaciones } from "@/lib/vacaciones/servidor";
import { ERROR_GENERICO_VACACIONES } from "@/lib/vacaciones/textos";

// Envío de una acción: un segundo toque mientras sale no manda nada y, si falla
// (por ejemplo, una pestaña vieja), se vuelve a pedir el dato real.
export function useEnvio() {
  const [enviando, iniciar] = useTransition();
  const ocupado = useRef(false);
  const router = useRouter();

  const enviar = (accion: () => Promise<ResultadoVacaciones>, alTerminar: (error: string | null) => void) => {
    if (ocupado.current) return;
    ocupado.current = true;
    iniciar(async () => {
      let error: string | null;
      try {
        error = (await accion()).error ?? null;
      } catch {
        error = ERROR_GENERICO_VACACIONES;
      }
      if (error) router.refresh();
      ocupado.current = false;
      alTerminar(error);
    });
  };
  return { enviando, enviar };
}
