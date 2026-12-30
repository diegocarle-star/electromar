// Series de capacitaciones: los apartados que se eligen en /capacitaciones.
// Sin dependencias del servidor: la usan las pantallas, el editor y las pruebas.
// La base tiene el mismo check (capacitaciones.serie in ('ia', 'multisoft', 'botmaker')).

export const SERIES = ["ia", "multisoft", "botmaker"] as const;
export type Serie = (typeof SERIES)[number];

export const esSerie = (valor: unknown): valor is Serie => SERIES.includes(valor as Serie);

// Material que acompaña a un apartado. Se abre en otra pestaña: el portal no
// sabe quién lo leyó o lo hizo.
export type Complemento = { titulo: string; texto: string; enlace: string };

export type DatosSerie = {
  nombre: string; // título del apartado
  corto: string; // para frases: "las capacitaciones de <corto>"
  ruta: string; // lista del apartado
  bajada: string;
  resumen: string; // una línea, en la tarjeta para elegir
  unidad: [string, string]; // singular y plural ("video", "videos")
  dibujo: string; // clave del dibujo en IconoHerramienta
  conCuestionario: boolean;
  vacio: { titulo: string; texto: string };
  manual?: Complemento; // PDF propio, en public/manuales/ (pide sesión, como cualquier página)
  cursoOficial?: Complemento; // curso del fabricante, en su propia página
};

export const DATOS_SERIE: Record<Serie, DatosSerie> = {
  ia: {
    nombre: "Capacitaciones de IA",
    corto: "IA",
    ruta: "/capacitaciones/ia",
    bajada:
      "Videos cortos sobre cómo usar la inteligencia artificial en el trabajo. Al final de cada uno hay unas preguntas para repasar.",
    resumen: "Videos cortos con preguntas de repaso",
    unidad: ["video", "videos"],
    dibujo: "capacitaciones",
    conCuestionario: true,
    vacio: { titulo: "Todavía no hay capacitaciones", texto: "Cuando se publique la primera, va a aparecer acá." },
  },
  multisoft: {
    nombre: "Capacitaciones de Multisoft",
    corto: "Multisoft",
    ruta: "/capacitaciones/multisoft",
    bajada:
      "Grabaciones de las capacitaciones de Multisoft, el sistema contable. Si tenés una duda puntual, probá primero con el Asistente de Multisoft desde el inicio.",
    resumen: "Grabaciones del sistema contable",
    unidad: ["grabación", "grabaciones"],
    dibujo: "capacitaciones-multisoft",
    conCuestionario: false,
    vacio: {
      titulo: "Todavía no hay capacitaciones cargadas",
      texto: "Cuando se publique la primera grabación, va a aparecer acá.",
    },
  },
  botmaker: {
    nombre: "Capacitaciones de Botmaker",
    corto: "Botmaker",
    ruta: "/capacitaciones/botmaker",
    bajada: "Para los asesores que atienden los chats: cómo trabajar en Botmaker con las reglas de Pensando Salud.",
    resumen: "Para asesores que atienden chats",
    unidad: ["video", "videos"],
    dibujo: "capacitaciones-botmaker",
    conCuestionario: true,
    vacio: { titulo: "Todavía no hay capacitaciones", texto: "Cuando se publique la primera, va a aparecer acá." },
    manual: {
      titulo: "Manual para asesores (PDF)",
      texto:
        "8 páginas para tener a mano mientras atendés: la pantalla de Chats, las 6 colas, cómo transferir y cerrar, textos para respuestas rápidas y qué revisar si algo falla.",
      enlace: "/manuales/asesores-botmaker.pdf",
    },
    cursoOficial: {
      titulo: "Curso oficial de Botmaker, con certificado",
      texto:
        "“Gestión de conversaciones en vivo”: 6 módulos, unos 40 minutos, a tu ritmo. Para empezarlo, Botmaker te pide iniciar sesión o crear una cuenta. Si algo no coincide con nuestro video, valen las reglas del video.",
      enlace: "https://help.botmaker.com/es/academy/courses/7828116495717034568",
    },
  },
};

// Todas las capacitaciones se ven en /capacitaciones/<id>; el "Volver" de esa
// pantalla lleva a la lista de su apartado.
export const rutaCapacitacion = (id: number) => `/capacitaciones/${id}`;

// Recordatorio fijo en el editor cuando la capacitación es de Multisoft.
export const RECORDATORIO_MULTISOFT =
  "Antes de subir: revisá que la grabación no muestre datos reales (afiliados, sueldos, montos) ni caras o nombres de quien no dio su OK. En YouTube, como “No listado”.";
