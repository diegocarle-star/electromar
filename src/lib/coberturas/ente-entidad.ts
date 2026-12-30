// Ente y Entidad reemplazan a la "Obra social" en el padrón de Coberturas. La lista es
// cerrada y la entidad depende del ente. Es la ÚNICA fuente para las pantallas y los
// importadores; la base la repite en el check de cob_afiliados.ente_entidad_check
// (y en private.cob_ente_entidad_valido), y las pruebas comparan las dos.
//
//   Bienestar -> OSYC, OSMITA, Bienestar
//   Pensando  -> OSFOT, OSMITA, OSCEP, Eminente
//   Eminente  -> Pensando
//
// Un afiliado puede estar sin ente ni entidad, o con entidad OSMITA y el ente sin completar
// (la lista no dice de qué ente es OSMITA: hay que elegirlo a mano).

export const ENTES = ["Bienestar", "Pensando", "Eminente"] as const;
export type Ente = (typeof ENTES)[number];

const ENTIDADES_POR_ENTE: Record<Ente, readonly string[]> = {
  Bienestar: ["OSYC", "OSMITA", "Bienestar"],
  Pensando: ["OSFOT", "OSMITA", "OSCEP", "Eminente"],
  Eminente: ["Pensando"],
};

export const ENTIDADES: readonly string[] = [...new Set(ENTES.flatMap((e) => ENTIDADES_POR_ENTE[e]))];

// La entidad que vale sin ente (queda "Ente sin completar").
export const ENTIDAD_SIN_ENTE = "OSMITA";

export type EnteEntidad = { ente: string | null; entidad: string | null };

const esEnte = (v: string): v is Ente => (ENTES as readonly string[]).includes(v);
const vacio = (v: string | null | undefined): boolean => v === null || v === undefined || v.trim() === "";

// Las entidades que se pueden elegir para un ente ("" o desconocido: ninguna).
export function entidadesDe(ente: string | null | undefined): readonly string[] {
  return ente && esEnte(ente) ? ENTIDADES_POR_ENTE[ente] : [];
}

// Los dos vacíos, un par de la lista, o entidad OSMITA sin ente.
export function esParValido(ente: string | null | undefined, entidad: string | null | undefined): boolean {
  if (vacio(ente)) return vacio(entidad) || entidad === ENTIDAD_SIN_ENTE;
  if (vacio(entidad)) return false;
  return entidadesDe(ente).includes(entidad as string);
}

// Al cambiar el ente se limpia la entidad que no corresponde; con Eminente queda Pensando,
// que es la única.
export function entidadAlCambiarEnte(ente: string | null | undefined, entidadActual: string): string {
  const posibles = entidadesDe(ente);
  if (posibles.length === 1) return posibles[0];
  return posibles.includes(entidadActual) ? entidadActual : "";
}

// "Pensando · OSFOT"; sin ente, "Sin ente · OSMITA"; sin nada, null (la pantalla pone su aviso).
export function textoEnteEntidad(ente: string | null | undefined, entidad: string | null | undefined): string | null {
  if (vacio(ente) && vacio(entidad)) return null;
  if (vacio(entidad)) return ente as string;
  return `${vacio(ente) ? "Sin ente" : ente} · ${entidad}`;
}

// El filtro "Ente sin completar": tiene entidad pero falta el ente.
export function enteSinCompletar(ente: string | null | undefined, entidad: string | null | undefined): boolean {
  return vacio(ente) && !vacio(entidad);
}

// De la obra social de la planilla (ya normalizada: OSFOT, OSCEP, OSYC, EMINENTE, OSMITA) al
// ente y la entidad. Cualquier otra (UP, PARTICULAR, ...) deja los dos vacíos: su texto ya
// queda en las notas.
const DE_PLANILLA: Record<string, EnteEntidad> = {
  OSFOT: { ente: "Pensando", entidad: "OSFOT" },
  OSCEP: { ente: "Pensando", entidad: "OSCEP" },
  OSYC: { ente: "Bienestar", entidad: "OSYC" },
  EMINENTE: { ente: "Pensando", entidad: "Eminente" },
  OSMITA: { ente: null, entidad: ENTIDAD_SIN_ENTE },
};

export function enteEntidadDeObraSocial(obraSocial: string | null | undefined): EnteEntidad {
  const clave = (obraSocial ?? "").trim().toUpperCase();
  const par = Object.hasOwn(DE_PLANILLA, clave) ? DE_PLANILLA[clave] : null;
  return par ? { ...par } : { ente: null, entidad: null };
}

// Lo que llega de la base o del navegador: un par que no es de la lista no se muestra.
export function normalizarEnteEntidad(ente: unknown, entidad: unknown): EnteEntidad {
  const e = typeof ente === "string" && ente.trim() !== "" ? ente.trim() : null;
  const n = typeof entidad === "string" && entidad.trim() !== "" ? entidad.trim() : null;
  return esParValido(e, n) ? { ente: e, entidad: n } : { ente: null, entidad: null };
}
