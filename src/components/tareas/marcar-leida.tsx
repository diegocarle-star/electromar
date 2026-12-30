"use client";

import { startTransition, useEffect } from "react";
import { marcarTareaLeida } from "@/app/(portal)/tareas/acciones";

// Si quien abre la tarea tiene mensajes sin leer, avisa a la base que ya los
// leyó y se vuelve a armar la página (así se apaga el punto de la lista y el
// número del menú). La base decide qué lado marca según quién llama. Si llega
// un mensaje con el chat abierto, `sinLeer` vuelve a ser true y se marca de
// nuevo. Se hace desde el navegador y no al armar la página porque el menú y
// la página se arman al mismo tiempo: el menú quedaría atrasado un refresco.
export function MarcarTareaLeida({ tareaId, sinLeer }: { tareaId: number; sinLeer: boolean }) {
  useEffect(() => {
    if (!sinLeer) return;
    startTransition(async () => {
      await marcarTareaLeida(tareaId);
    });
  }, [tareaId, sinLeer]);
  return null;
}
