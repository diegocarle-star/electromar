"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { convieneRefrescar } from "@/lib/avisos-directos/pantalla";
import { sesionVencidaEnNavegador } from "@/lib/avisos-directos/subir";
import { TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import type { ResultadoAviso } from "@/lib/avisos-directos/tipos";

// `local`: el error salió antes de llegar al servidor (no hace falta refrescar).
type Resultado = ResultadoAviso & { local?: boolean };

// Lo común de todo envío. Antes mira la sesión: si venció, la acción redirigiría
// al login y se perdería lo escrito. Si la base rechaza, la pantalla trae el estado
// real sin borrar nada. Sin respuesta (sin red) NO se refresca: se recargaría todo.
export function useEnvio() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  // Los botones que envían usan aria-disabled (no pierden el foco): acá se frena el doble envío.
  const enCurso = useRef(false);

  const enviar = (accion: () => Promise<Resultado>, alSalirBien?: (r: ResultadoAviso) => void) => {
    if (enCurso.current) return;
    enCurso.current = true;
    setError(null);
    iniciar(async () => {
      try {
        if (await sesionVencidaEnNavegador()) return setError(T.sesionVencida);
        const r = await accion();
        if (!r.error) return alSalirBien?.(r);
        setError(r.error);
        if (!r.local && convieneRefrescar(r.error)) router.refresh();
      } catch {
        setError((await sesionVencidaEnNavegador().catch(() => false)) ? T.sesionVencida : T.errorEnvio);
      } finally {
        enCurso.current = false;
      }
    });
  };

  return { error, setError, ocupado, enviar };
}
