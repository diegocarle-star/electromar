// Textos visibles de "Áreas" (02/12), todos juntos para poder cambiarlos fácil.
// Sin "server-only": los usan también los componentes del navegador.
export const TEXTOS_AREAS = {
  titulo: "Áreas",
  bajada:
    "Sirven para ordenar: a qué sector pertenece cada persona y cómo se agrupan las herramientas en el Inicio. No dan permisos.",
  vacia: "Todavía no hay áreas.",
  listaTitulo: "Áreas cargadas",
  cuantas: (n: number) => (n === 1 ? "1 área" : `${n} áreas`),
  nuevaEtiqueta: "Nueva área",
  agregar: "Agregar",
  renombrar: "Renombrar",
  borrar: "Borrar",
  guardar: "Guardar",
  cancelar: "Cancelar",
  borrarArea: "Borrar área",
  nombreCorto: "El nombre del área tiene que tener al menos 2 letras.",
  nombreLargo: "El nombre del área puede tener hasta 60 caracteres.",
  reservado: "\"General\" es el grupo del Inicio para las herramientas sin área. Elegí otro nombre.",
  repetida: (nombre: string) => `Ya existe el área "${nombre}".`,
  noExiste: "Esa área ya no existe. Recargá la página.",
  errorGenerico: "No se pudo guardar. Probá de nuevo.",
  creada: "Área agregada.",
  renombrada: "Área renombrada.",
  borrada: "Área borrada.",
  nadie: "Nadie la usa.",
  personas: (n: number) => (n === 1 ? "La tiene 1 persona." : `La tienen ${n} personas.`),
  herramientas: (lista: string[]) => `Estas herramientas pasan a General: ${lista.join(", ")}.`,
} as const;
