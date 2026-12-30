"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { refrescarConCuidado } from "@/lib/sesion/refresco";
import { createClientNavegador } from "@/lib/supabase/navegador";

// Si la sesión venció, lo sabe toda la pestaña: refresca el chat abierto, pero el
// cartel lo muestra el layout.
let vencida = false;
const oyentes = new Set<() => void>();
function anotarSesion(ahora: boolean) {
  if (ahora === vencida) return;
  vencida = ahora;
  oyentes.forEach((avisar) => avisar());
}
const suscribir = (avisar: () => void) => {
  oyentes.add(avisar);
  return () => void oyentes.delete(avisar);
};

export const useSesionVencida = () =>
  useSyncExternalStore(
    suscribir,
    () => vencida,
    () => false,
  );

// Para los refrescos que hace el portal solo. Los que siguen a un envío que ya salió
// bien pueden usar router.refresh() directo.
export function useRefrescoSeguro(): () => void {
  const router = useRouter();
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  return useCallback(() => {
    void refrescarConCuidado({
      consultar: async () => {
        // getUser() le pregunta a Supabase y, si hace falta, renueva la sesión.
        const { data, error } = await createClientNavegador().auth.getUser();
        return { hayUsuario: Boolean(data.user), error };
      },
      sigueMontado: () => montado.current,
      refrescar: () => router.refresh(),
      alSaberSesion: anotarSesion,
    });
  }, [router]);
}
