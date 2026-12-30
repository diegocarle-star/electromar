"use client";

import { startTransition, useEffect } from "react";
import { marcarConsultaLeida } from "@/app/(portal)/consultas/acciones";

// Si quien abre el chat tiene algo sin leer (el dueño, una respuesta; un
// admin, un mensaje del empleado), avisa a la base que ya lo leyó y se vuelve
// a armar la página (así se apaga el punto de la lista y el número del menú).
// La base decide qué lado marca según quién llama. Si llega un mensaje con el
// chat abierto, `sinLeer` vuelve a ser true y se marca de nuevo. Se hace desde el navegador y no al armar la página porque
// el menú y la página se arman al mismo tiempo: el menú quedaría
// atrasado un refresco.
export function MarcarLeida({ reporteId, sinLeer }: { reporteId: number; sinLeer: boolean }) {
  useEffect(() => {
    if (!sinLeer) return;
    startTransition(async () => {
      await marcarConsultaLeida(reporteId);
    });
  }, [reporteId, sinLeer]);
  return null;
}
