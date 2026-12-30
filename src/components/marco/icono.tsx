import type { NombreIcono } from "@/lib/marco/secciones";

// Íconos del marco (menú, encabezado, menú de cuenta). Todos con el mismo
// trazo de 1,7 y 24×24, igual que los de las herramientas. Son decorativos:
// el texto de al lado (o el aria-label del botón) dice qué es.
type Extra =
  | "salir"
  | "menu"
  | "cerrar"
  | "campana"
  | "torta"
  | "latido"
  | "externo"
  | "flecha"
  | "estrella"
  | "grilla"
  | "bombilla"
  | "calendario"
  | "chevron"
  | "reproducir"
  | "ojo"
  | "ojo-tachado"
  | "descargar"
  | "candado"
  | "lupa"
  | "clip"
  | "mas"
  | "filtro"
  | "atras"
  | "avance"
  | "alerta"
  | "balanza";

const TRAZOS: Record<NombreIcono | Extra, React.ReactNode> = {
  calendario: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10h16M8 3v4M16 3v4M9.5 14.5l2 2 3.5-4" />
    </>
  ),
  chevron: <path d="m9.5 6 6 6-6 6" />,
  ojo: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "ojo-tachado": (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
      <path d="M4 4l16 16" />
    </>
  ),
  // Portapapeles con tilde (Tareas)
  tarea: (
    <>
      <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
      <path d="M9 3h6v3H9zM9 13l2 2 4-4.5" />
    </>
  ),
  // Escudo con cruz (Coberturas especiales)
  coberturas: (
    <>
      <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V6z" />
      <path d="M12 9v6M9 12h6" />
    </>
  ),
  reproducir: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m10 8.5 5 3.5-5 3.5z" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  casa: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  megafono: <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />,
  recibo: <path d="M6 2.5h12v19l-3-2-3 2-3-2-3 2zM9 7.5h6M9 11.5h6M9 15.5h3" />,
  charla: <path d="M4 5h16v11H9l-5 4z" />,
  birrete: <path d="m2 9 10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6" />,
  subir: <path d="M12 16V4m-5 5 5-5 5 5M5 20h14" />,
  personas: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" />
    </>
  ),
  bandeja: <path d="M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z" />,
  usuario: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </>
  ),
  salir: <path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  campana: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" />,
  torta: (
    <path d="M4 21h16v-8H4zM4 16.5c2 1 3 1 4 0s2-1 4 0 3 1 4 0 2-1 4 0M8 13v-3M12 13v-3M16 13v-3M8 7c-.8-1 0-2 0-2s.8 1 0 2M12 7c-.8-1 0-2 0-2s.8 1 0 2M16 7c-.8-1 0-2 0-2s.8 1 0 2" />
  ),
  latido: (
    <>
      <path d="M20.5 8.5C20.5 14 12 20 12 20S3.5 14 3.5 8.5a4.5 4.5 0 0 1 8.5-2 4.5 4.5 0 0 1 8.5 2" />
      <path d="M3.5 12h5l1.5-3 3 5 1.5-2h6" />
    </>
  ),
  descargar: <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" />,
  externo: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  flecha: <path d="M5 12h14m-5-5 5 5-5 5" />,
  estrella: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  grilla: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2" />
    </>
  ),
  bombilla: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />,
  clip: <path d="m20.5 11.5-8.4 8.4a5 5 0 0 1-7.1-7.1l8.8-8.8a3.3 3.3 0 0 1 4.7 4.7l-8.8 8.8a1.7 1.7 0 0 1-2.4-2.4l8.1-8.1" />,
  mas: <path d="M12 5v14M5 12h14" />,
  filtro: <path d="M4 6h16M7 12h10M10 18h4" />,
  atras: <path d="M19 12H5M11 6l-6 6 6 6" />,
  // Las secciones de Avisos directos
  avance: <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />,
  alerta: <path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.1" />,
  balanza: (
    <path d="m16 16 3-8 3 8c-.9.65-1.9 1-3 1s-2.1-.35-3-1zM2 16l3-8 3 8c-.9.65-1.9 1-3 1s-2.1-.35-3-1zM7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
  ),
  lupa: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  candado: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3M12 15v2" />
    </>
  ),
};

export type NombreIconoMarco = keyof typeof TRAZOS;

export function Icono({ nombre, className = "icono" }: { nombre: NombreIconoMarco; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {TRAZOS[nombre]}
    </svg>
  );
}
