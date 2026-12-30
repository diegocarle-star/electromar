// Textos visibles del buscador (pedido de Baltazar, F3). Sin "server-only".

export type TipoResultado = "herramienta" | "tarea" | "consulta" | "comunicado" | "capacitacion";

export const TEXTOS = {
  titulo: "Buscar",
  etiqueta: "Buscar en el portal",
  placeholder: "Buscar herramientas, tareas, consultas…",
  boton: "Buscar",
  bajada: "Busca en tus herramientas, tus tareas y sus chats, tus consultas, los comunicados y las capacitaciones. Solo ves lo que ya podías ver.",
  vacio: "Escribí al menos 2 letras para buscar.",
  sinResultados: (q: string) => `No encontramos nada con “${q}”.`,
  resultados: (n: number, q: string) => (n === 1 ? `1 resultado para “${q}”` : `${n} resultados para “${q}”`),
  error: "No se pudo buscar. Probá de nuevo en un rato.",
  invalida: "La búsqueda tiene que tener entre 2 y 80 caracteres.",
  tope: "Se muestran los más recientes de cada tipo.",
} as const;

export const NOMBRE_TIPO: Record<TipoResultado, string> = {
  herramienta: "Herramientas",
  tarea: "Tareas",
  consulta: "Consultas",
  comunicado: "Comunicados",
  capacitacion: "Capacitaciones",
};

// Herramientas primero: es la búsqueda rápida más común (abrir una herramienta por su nombre).
export const ORDEN_TIPOS: TipoResultado[] = ["herramienta", "tarea", "consulta", "comunicado", "capacitacion"];
