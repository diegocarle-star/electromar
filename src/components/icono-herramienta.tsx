import type { ReactNode } from "react";

// Dibujos de cada herramienta del inicio, por su identificador (slug).
// Son decorativos: no reemplazan al nombre, por eso van con aria-hidden.
// Para una herramienta nueva: agregá acá una entrada con su slug. Si no
// tiene, se muestra el dibujo "general".
const DIBUJOS: Record<string, ReactNode> = {
  // Autorizar formularios (el médico): una planilla con el tilde
  "autorizar-formularios": (
    <>
      <path d="M7 4h10v17H7z" />
      <path d="M10 4V3h4v1M9.5 12l2 2 3.5-4" />
      <path d="M9.5 17.5h5" />
    </>
  ),
  // Convertidor: dos flechas, de un formato a otro
  "convertidor-portal": (
    <>
      <path d="M4 8h13M13 4l4 4-4 4" />
      <path d="M20 16H7M11 12l-4 4 4 4" />
    </>
  ),
  // Cuadros Tarifarios SSS: una tabla de precios con el signo $
  "cuadros-tarifarios": (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18" />
      <path d="M14.2 12.3c-.4-.5-1.2-.8-2.2-.8-1.3 0-2.2.6-2.2 1.4 0 1.9 4.4 1 4.4 2.9 0 .8-.9 1.4-2.2 1.4-1 0-1.8-.3-2.2-.8M12 10.6v7.6" />
    </>
  ),
  // Facturas recibidas: un comprobante
  "facturas-portal": (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  // Planilla de facturas: una tabla
  facturas: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 4v16" />
    </>
  ),
  // Asistente de Infomedical: un globo de conversación
  "dudas-infomedical": (
    <>
      <path d="M4 5h16v11H10l-6 4z" />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </>
  ),
  // Capacitaciones: una pantalla con el botón de reproducir
  capacitaciones: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M10.5 8l4.5 2.5-4.5 2.5z" />
      <path d="M8 21h8" />
    </>
  ),
  // Capacitaciones de Multisoft (tarjeta de /capacitaciones): un libro mayor abierto
  "capacitaciones-multisoft": (
    <>
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" />
      <path d="M12 6.5v13" />
      <path d="M6 9h3.5M6 12h3.5M14.5 9H18M14.5 12H18" />
    </>
  ),
  // Capacitaciones de Botmaker (tarjeta de /capacitaciones): auriculares de quien atiende
  "capacitaciones-botmaker": (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="13" width="4" height="6" rx="1.5" />
      <rect x="17" y="13" width="4" height="6" rx="1.5" />
      <path d="M19 19c0 1.5-1.5 2.5-4 2.5h-2" />
    </>
  ),
  // Asistente de Multisoft: el globo de conversación con un signo de pregunta
  "asistente-multisoft": (
    <>
      <path d="M4 5h16v11H10l-6 4z" />
      <path d="M10.2 8.8a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.3" />
      <path d="M12 14h.01" />
    </>
  ),
  // Asistente de Botmaker: el globo de conversación con los puntos de un chat
  "asistente-botmaker": (
    <>
      <path d="M4 5h16v11H10l-6 4z" />
      <path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" strokeWidth="2.4" />
    </>
  ),
  // Coberturas especiales: escudo con cruz (el mismo del módulo)
  "coberturas-especiales": (
    <>
      <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V6z" />
      <path d="M12 9v6M9 12h6" />
    </>
  ),
  // Prestadores: clínica / centro de salud con cruz
  prestadores: (
    <>
      <path d="M4 20V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13" />
      <path d="M2 20h20" />
      <path d="M12 8.5v5M9.5 11h5" />
      <path d="M9.5 20v-3.5h5V20" />
    </>
  ),
  general: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
    </>
  ),
};

// `className` permite cambiar el recuadro (la tarjeta del inicio lo usa de
// 44 px con el chip rosa o verde).
export function IconoHerramienta({
  slug,
  className = "flex h-11 w-11 shrink-0 items-center justify-center rounded-medio bg-papel text-oscuro",
  claseDibujo = "h-6 w-6",
}: {
  slug: string;
  className?: string;
  claseDibujo?: string;
}) {
  return (
    <span aria-hidden="true" className={className}>
      <svg
        viewBox="0 0 24 24"
        className={claseDibujo}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        {DIBUJOS[slug] ?? DIBUJOS.general}
      </svg>
    </span>
  );
}
