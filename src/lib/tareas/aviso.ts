// Funciones puras para interpretar los avisos del timbre y decidir cuándo
// suena el aviso de tarea nueva. Sin "server-only" ni dependencias del
// navegador para poder probarlas directo en Node.

export type TipoAvisoTimbre =
  | "consulta"
  | "tarea"
  | "tarea_nueva"
  | "hora_extra"
  | "hora_extra_nueva"
  | "hora_extra_resuelta"
  | "inasistencia"
  | "aviso_directo"
  | "vacaciones"
  | "externa";
export type AvisoTimbre = { tipo: TipoAvisoTimbre; id: number };

const TIPOS_TIMBRE: ReadonlySet<string> = new Set<TipoAvisoTimbre>([
  "consulta",
  "tarea",
  "tarea_nueva",
  "hora_extra",
  "hora_extra_nueva",
  "hora_extra_resuelta",
  "inasistencia",
  "aviso_directo",
  "vacaciones",
  "externa",
]);

// Valida el payload que llega por Realtime: es un borde y nunca se confía
// en su forma sin comprobarla.
export function leerAvisoTimbre(payload: unknown): AvisoTimbre | null {
  if (typeof payload !== "object" || payload === null) return null;
  const { tipo, id } = payload as Record<string, unknown>;
  const n = Number(id);
  if (typeof tipo !== "string" || !TIPOS_TIMBRE.has(tipo) || !Number.isSafeInteger(n) || n <= 0) {
    return null;
  }
  return { tipo: tipo as TipoAvisoTimbre, id: n };
}

export function esTareaNueva(aviso: { tipo: string; id: number }): boolean {
  return aviso.tipo === "tarea_nueva" && Number.isSafeInteger(aviso.id) && aviso.id > 0;
}

export function esHoraExtraNueva(aviso: { tipo: string; id: number }): boolean {
  return aviso.tipo === "hora_extra_nueva" && Number.isSafeInteger(aviso.id) && aviso.id > 0;
}

export function esHoraExtraResuelta(aviso: { tipo: string; id: number }): boolean {
  return aviso.tipo === "hora_extra_resuelta" && Number.isSafeInteger(aviso.id) && aviso.id > 0;
}

export function sonidoEstaSilenciado(valorGuardado: string | null): boolean {
  return valorGuardado === "no";
}

export function valorParaGuardarSonido(silenciado: boolean): "no" | "si" {
  return silenciado ? "no" : "si";
}

export function debeSonarAviso(aviso: { tipo: string; id: number }, silenciado: boolean): boolean {
  return esTareaNueva(aviso) && !silenciado;
}

export function debeSonarAvisoHoraExtra(
  aviso: { tipo: string; id: number },
  esAdmin: boolean,
  silenciado: boolean,
): boolean {
  if (silenciado) return false;
  return (esAdmin && esHoraExtraNueva(aviso)) || esHoraExtraResuelta(aviso);
}

export function rutaDeTareaNueva(id: number): string {
  return `/tareas/${id}`;
}

export function rutaDeHoraExtraAdmin(id: number): string {
  return `/admin/horas-extra/${id}`;
}

export function rutaDeHoraExtraMias(id: number): string {
  return `/mi-jornada/horas-extra/${id}`;
}
