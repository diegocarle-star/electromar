// Validaciones de los formularios de Novedades: los mismos límites que la
// base (que igual vuelve a controlar todo). Funciones puras, probadas en
// pruebas/novedades. Sin "server-only": las usan también los formularios.
import { diaMesValido, esFechaISO } from "./fechas";

// Cantidad de caracteres como los cuenta la base (char_length).
export const largo = (texto: string) => [...texto].length;
// Saca espacios, tabulaciones y saltos de línea de las puntas (como la base).
export const limpiar = (texto: string) => texto.replace(/^\s+|\s+$/g, "");

export const LIMITES = {
  tituloMin: 3,
  tituloMax: 120,
  cuerpoMax: 5000,
  enlaceMax: 500,
  descripcionMax: 500,
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

// Un enlace opcional: vacío = sin enlace. Si hay, tiene que ser https.
function validarEnlace(enlace: string): { ok: true; valor: string | null } | { ok: false; error: string } {
  const e = limpiar(enlace);
  if (e === "") return { ok: true, valor: null };
  if (largo(e) > LIMITES.enlaceMax) return { ok: false, error: "El enlace es muy largo (máximo 500 caracteres)." };
  if (!/^https:\/\/\S+$/.test(e)) return { ok: false, error: "El enlace tiene que empezar con https:// y no llevar espacios." };
  try {
    new URL(e);
  } catch {
    return { ok: false, error: "El enlace no es una dirección válida." };
  }
  return { ok: true, valor: e };
}

function validarTitulo(titulo: string): string | null {
  const t = limpiar(titulo);
  if (/[\r\n]/.test(t)) return "El título va en una sola línea.";
  if (largo(t) < LIMITES.tituloMin) return "El título es muy corto (mínimo 3 caracteres).";
  if (largo(t) > LIMITES.tituloMax) return "El título es muy largo (máximo 120 caracteres).";
  return null;
}

export type DatosComunicado = {
  titulo: string;
  cuerpo: string;
  enlace: string | null;
  pide_confirmacion: boolean;
  importante: boolean;
  destacar_hasta: string | null;
};

export function validarComunicado(c: {
  titulo: unknown;
  cuerpo: unknown;
  enlace: unknown;
  pideConfirmacion: unknown;
  importante?: unknown;
  destacarHasta: unknown;
}): Resultado<DatosComunicado> {
  if (typeof c.titulo !== "string" || typeof c.cuerpo !== "string" || typeof c.enlace !== "string" || typeof c.destacarHasta !== "string") {
    return { ok: false, error: "Faltan datos. Recargá la página." };
  }
  const problemaTitulo = validarTitulo(c.titulo);
  if (problemaTitulo) return { ok: false, error: problemaTitulo };

  const cuerpo = limpiar(c.cuerpo);
  if (cuerpo === "") return { ok: false, error: "Escribí el texto del comunicado." };
  if (largo(cuerpo) > LIMITES.cuerpoMax) return { ok: false, error: "El texto es muy largo (máximo 5000 caracteres)." };

  const enlace = validarEnlace(c.enlace);
  if (!enlace.ok) return enlace;

  const destacar = limpiar(c.destacarHasta);
  if (destacar !== "" && !esFechaISO(destacar)) return { ok: false, error: "La fecha de “destacar hasta” no es válida." };

  return {
    ok: true,
    datos: {
      titulo: limpiar(c.titulo),
      cuerpo,
      enlace: enlace.valor,
      pide_confirmacion: c.pideConfirmacion === true,
      importante: c.importante === true,
      destacar_hasta: destacar === "" ? null : destacar,
    },
  };
}

export type DatosEfemeride = {
  dia: number;
  mes: number;
  titulo: string;
  descripcion: string | null;
  enlace: string | null;
  activa: boolean;
};

export function validarEfemeride(e: {
  dia: unknown;
  mes: unknown;
  titulo: unknown;
  descripcion: unknown;
  enlace: unknown;
  activa: unknown;
}): Resultado<DatosEfemeride> {
  const dia = Number(e.dia);
  const mes = Number(e.mes);
  if (!diaMesValido(dia, mes)) return { ok: false, error: "Esa fecha no existe. Revisá el día y el mes." };
  if (typeof e.titulo !== "string" || typeof e.descripcion !== "string" || typeof e.enlace !== "string") {
    return { ok: false, error: "Faltan datos. Recargá la página." };
  }
  const problemaTitulo = validarTitulo(e.titulo);
  if (problemaTitulo) return { ok: false, error: problemaTitulo };
  const descripcion = limpiar(e.descripcion);
  if (largo(descripcion) > LIMITES.descripcionMax) return { ok: false, error: "La descripción es muy larga (máximo 500 caracteres)." };
  const enlace = validarEnlace(e.enlace);
  if (!enlace.ok) return enlace;
  return {
    ok: true,
    datos: {
      dia,
      mes,
      titulo: limpiar(e.titulo),
      descripcion: descripcion === "" ? null : descripcion,
      enlace: enlace.valor,
      activa: e.activa !== false,
    },
  };
}

export function validarCumple(dia: unknown, mes: unknown): Resultado<{ dia: number; mes: number }> {
  const d = Number(dia);
  const m = Number(mes);
  if (!diaMesValido(d, m)) return { ok: false, error: "Esa fecha no existe. Revisá el día y el mes." };
  return { ok: true, datos: { dia: d, mes: m } };
}

// El cuerpo se muestra en párrafos: se separan con una o más líneas en blanco.
export const parrafos = (cuerpo: string) =>
  cuerpo
    .split(/\n[ \t]*\n+/)
    .map((p) => limpiar(p))
    .filter(Boolean);

// Busca un código conocido dentro del mensaje de error de la base.
export function codigoDeError(mensaje: string, codigos: string[]): string | null {
  return codigos.find((c) => mensaje.includes(c)) ?? null;
}
