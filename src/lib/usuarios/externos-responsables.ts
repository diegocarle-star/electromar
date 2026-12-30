// "Consultas a externos" en Usuarios: validación previa, antes de escribir nada.
// Pura y sin acceso a la base. La autoridad es `guardar_responsables_externos` (migración 20261221120000).

export const EXTERNOS_MAXIMO = 200;

const ELEGI_UNO = "Elegí al menos una organización externa que pueda atender.";
const EXTERNOS_INVALIDOS = "Alguna de las organizaciones externas elegidas no es válida. Recargá la ficha y probá de nuevo.";
const GENERICO = "No se pudo guardar a qué externos puede atender. Probá de nuevo.";

const ERRORES_RESPONSABLES: Record<string, string> = {
  responsables_vacios: ELEGI_UNO,
  responsables_invalidos: EXTERNOS_INVALIDOS,
  no_podes_cambiar_tus_permisos: "No podés cambiar tus propios permisos: te los cambia otro administrador.",
  no_autorizado: "No tenés permiso para cambiar esto.",
};

export function textoErrorResponsablesExternos(codigo: string | undefined): string {
  return (codigo !== undefined && ERRORES_RESPONSABLES[codigo]) || GENERICO;
}

export const codigoErrorResponsablesExternos = (mensaje: string | undefined): string =>
  mensaje !== undefined && mensaje in ERRORES_RESPONSABLES ? mensaje : "desconocido";

export type ResultadoResponsablesExternos =
  | { cambiar: false }
  | { error: string }
  | { cambiar: true; puede: boolean; externos: number[] };

export function leerResponsablesExternos(entrada: {
  disponible: boolean;
  marcada: boolean;
  ids: string[];
}): ResultadoResponsablesExternos {
  if (!entrada.disponible) return { cambiar: false };
  if (!entrada.marcada) return { cambiar: true, puede: false, externos: [] };

  const externos: number[] = [];
  for (const crudo of entrada.ids) {
    const n = Number(crudo.trim());
    if (!Number.isInteger(n) || n <= 0) return { error: EXTERNOS_INVALIDOS };
    externos.push(n);
  }
  if (externos.length === 0) return { error: ELEGI_UNO };
  if (externos.length > EXTERNOS_MAXIMO) return { error: EXTERNOS_INVALIDOS };
  if (new Set(externos).size !== externos.length) return { error: EXTERNOS_INVALIDOS };
  return { cambiar: true, puede: true, externos };
}

type Responsables = { puede: boolean; externos: number[] };

export function hayCambioResponsablesExternos(guardado: Responsables, nuevo: Responsables): boolean {
  if (guardado.puede !== nuevo.puede) return true;
  if (guardado.externos.length !== nuevo.externos.length) return true;
  const actuales = new Set(guardado.externos);
  return nuevo.externos.some((id) => !actuales.has(id));
}
