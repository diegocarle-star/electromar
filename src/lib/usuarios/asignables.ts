// "Puede asignar tareas" en Usuarios: validación previa, antes de escribir nada.
// Pura y sin acceso a la base. La autoridad es `guardar_asignables` (migración 20261220120000).

export const ASIGNABLES_MAXIMO = 200;

const ELEGI_UNA = "Elegí al menos una persona a la que pueda asignarle tareas.";
const PERSONAS_INVALIDAS = "Alguna de las personas elegidas no es válida. Recargá la ficha y probá de nuevo.";
const GENERICO = "No se pudo guardar a quiénes puede asignar tareas. Probá de nuevo.";

// Textos de los errores que devuelve `guardar_asignables` (nunca se muestra el mensaje crudo).
const ERRORES_USUARIOS: Record<string, string> = {
  asignables_vacios: ELEGI_UNA,
  asignables_invalidos: PERSONAS_INVALIDAS,
  no_podes_cambiar_tus_permisos: "No podés cambiar tus propios permisos: te los cambia otro administrador.",
  no_autorizado: "No tenés permiso para cambiar esto.",
};

export function textoErrorAsignables(codigo: string | undefined): string {
  return (codigo !== undefined && ERRORES_USUARIOS[codigo]) || GENERICO;
}

// Para el log: solo se registra un código conocido, nunca un mensaje que pueda traer datos.
export const codigoErrorAsignables = (mensaje: string | undefined): string =>
  mensaje !== undefined && mensaje in ERRORES_USUARIOS ? mensaje : "desconocido";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultadoAsignables =
  | { cambiar: false }
  | { error: string }
  | { cambiar: true; puede: boolean; personas: string[] };

export function leerAsignables(entrada: {
  disponible: boolean; // la casilla estaba en pantalla (la base tiene la migración)
  marcada: boolean;
  ids: string[];
  propioId?: string; // la ficha que se edita: no puede asignarse tareas a sí misma
}): ResultadoAsignables {
  if (!entrada.disponible) return { cambiar: false };
  if (!entrada.marcada) return { cambiar: true, puede: false, personas: [] };

  const personas = entrada.ids.map((id) => id.trim().toLowerCase());
  if (personas.length === 0) return { error: ELEGI_UNA };
  if (personas.length > ASIGNABLES_MAXIMO) return { error: PERSONAS_INVALIDAS };
  if (personas.some((id) => !RE_UUID.test(id))) return { error: PERSONAS_INVALIDAS };
  if (new Set(personas).size !== personas.length) return { error: PERSONAS_INVALIDAS };
  if (entrada.propioId !== undefined && personas.includes(entrada.propioId.toLowerCase())) {
    return { error: PERSONAS_INVALIDAS };
  }
  return { cambiar: true, puede: true, personas };
}

type Asignables = { puede: boolean; personas: string[] };

// ¿Hay algo que guardar? Compara el permiso y el conjunto de personas (sin importar el orden).
export function hayCambioAsignables(guardado: Asignables, nuevo: Asignables): boolean {
  if (guardado.puede !== nuevo.puede) return true;
  if (guardado.personas.length !== nuevo.personas.length) return true;
  const actuales = new Set(guardado.personas.map((id) => id.toLowerCase()));
  return nuevo.personas.some((id) => !actuales.has(id.toLowerCase()));
}
