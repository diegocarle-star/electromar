import type { ReactNode } from "react";
import type { TonoEtiqueta } from "@/lib/presencia/vista";

// Pastilla de estado de Presencia (globals.css: .etiqueta*). El texto dice el
// estado; el punto y el color son un refuerzo, nunca la única señal.
export function Etiqueta({
  tono,
  punto = false,
  grande = false,
  children,
}: {
  tono: TonoEtiqueta;
  punto?: boolean;
  grande?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={`etiqueta etiqueta-${tono}${grande ? " etiqueta-grande" : ""}`}>
      {punto ? <span className="etiqueta-punto" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}
