// Filtrado, búsqueda y ordenamiento puro de prestadores.

import { normalizarTexto, plazoNumerico } from "./normalizar";
import {
  FILTRO_SIN_RED,
  type FiltrosPrestadores,
  type OrdenPrestadores,
  type PrestadorBase,
} from "./tipos";

export const FILTROS_INICIALES: FiltrosPrestadores = {
  texto: "",
  entidad: "todas",
  red: "todas",
  provincia: "todas",
  zona: "todas",
  plazo: "todos",
  publica: "todos",
};

export function hayFiltrosActivos(f: FiltrosPrestadores): boolean {
  return (
    f.texto.trim().length > 0 ||
    f.entidad !== "todas" ||
    f.red !== "todas" ||
    f.provincia !== "todas" ||
    f.zona !== "todas" ||
    f.plazo !== "todos" ||
    f.publica !== "todos"
  );
}

/** Opciones únicas ordenadas para poblar los selects de filtros. */
export function extraerOpcionesFiltros(lista: PrestadorBase[]) {
  const unicos = (valores: (string | null)[]) =>
    [...new Set(valores.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, "es"));

  const redes = unicos(lista.map((p) => p.red));
  const haySinRed = lista.some((p) => !p.red);
  const provincias = unicos(lista.map((p) => p.provincia));
  const zonas = unicos(lista.map((p) => p.zona));
  const plazos = unicos(lista.map((p) => p.plazoPago)).sort((a, b) => plazoNumerico(a) - plazoNumerico(b));

  return { redes, haySinRed, provincias, zonas, plazos };
}

function coincideEntidad(p: PrestadorBase, entidad: FiltrosPrestadores["entidad"]): boolean {
  if (entidad === "todas") return true;
  if (entidad === "bienestar") return p.tieneBienestar;
  if (entidad === "pensando") return p.tienePensando;
  if (entidad === "ambas") return p.tieneBienestar && p.tienePensando;
  return !p.tieneBienestar && !p.tienePensando;
}

function textoBuscable(p: PrestadorBase): string {
  return normalizarTexto(
    [
      p.nombre,
      p.razonSocial,
      p.cuit,
      p.cuitDigitos,
      p.red,
      p.provincia,
      p.zona,
      p.localidad,
      p.direccion,
      p.distrito,
      p.codigoPrestador,
      p.convenio,
      p.usuarioPresmed,
      p.bienestarSalud,
      p.pensandoSalud,
      p.planesTexto,
      p.mailConvenios,
      p.mailFacturacion,
      p.mailPagos,
      p.mailAutorizaciones,
      p.mailInternacion,
      p.mails,
      p.banco,
      p.cbu,
      p.observaciones,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function coincideTexto(p: PrestadorBase, consulta: string): boolean {
  const limpia = normalizarTexto(consulta);
  if (!limpia) return true;

  const corpus = textoBuscable(p);
  const digitosConsulta = consulta.replace(/\D/g, "");
  // Si el usuario escribe un CUIT con guiones o puntos (ej. "30-11223344-5"),
  // también permitimos encontrarlo contra cuitDigitos sin guiones.
  const tokens = limpia.split(" ").filter(Boolean);
  return tokens.every((tok) => {
    if (corpus.includes(tok)) return true;
    const tokDigitos = tok.replace(/\D/g, "");
    if (tokDigitos.length >= 3 && p.cuitDigitos && p.cuitDigitos.includes(tokDigitos)) return true;
    return digitosConsulta.length >= 6 && p.cuitDigitos !== null && p.cuitDigitos.includes(digitosConsulta);
  });
}

function compararTextoOpcional(a: string | null, b: string | null): number {
  if (a && b) return a.localeCompare(b, "es");
  if (a) return -1;
  if (b) return 1;
  return 0;
}

export function filtrarYOrdenarPrestadores<T extends PrestadorBase>(
  lista: T[],
  filtros: FiltrosPrestadores,
  orden: OrdenPrestadores,
): T[] {
  const filtrada = lista.filter((p) => {
    if (!coincideEntidad(p, filtros.entidad)) return false;
    if (filtros.red === FILTRO_SIN_RED) {
      if (p.red !== null) return false;
    } else if (filtros.red !== "todas" && p.red !== filtros.red) {
      return false;
    }
    if (filtros.provincia !== "todas" && p.provincia !== filtros.provincia) return false;
    if (filtros.zona !== "todas" && p.zona !== filtros.zona) return false;
    if (filtros.plazo !== "todos" && p.plazoPago !== filtros.plazo) return false;
    if (filtros.publica === "si" && !p.publicaEnCartilla) return false;
    if (filtros.publica === "no" && p.publicaEnCartilla) return false;
    return coincideTexto(p, filtros.texto);
  });

  return filtrada.sort((a, b) => {
    if (orden === "nombre-desc") return b.nombre.localeCompare(a.nombre, "es");
    if (orden === "provincia") {
      const cmp = compararTextoOpcional(a.provincia, b.provincia);
      return cmp !== 0 ? cmp : a.nombre.localeCompare(b.nombre, "es");
    }
    if (orden === "red") {
      const cmp = compararTextoOpcional(a.red, b.red);
      return cmp !== 0 ? cmp : a.nombre.localeCompare(b.nombre, "es");
    }
    if (orden === "plazo") {
      const cmp = plazoNumerico(a.plazoPago) - plazoNumerico(b.plazoPago);
      return cmp !== 0 ? cmp : a.nombre.localeCompare(b.nombre, "es");
    }
    return a.nombre.localeCompare(b.nombre, "es");
  });
}
