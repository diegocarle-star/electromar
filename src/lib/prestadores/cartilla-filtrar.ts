// Filtrado, búsqueda, extracción de opciones en cascada y ordenamiento puro
// para Cartilla médica y Farmacias.

import { normalizarTexto } from "./normalizar";
import {
  FILTRO_SIN_RED,
  type FiltroEntidad,
  type FiltrosCartillaMedica,
  type FiltrosFarmacias,
  type OrdenCartilla,
  type SedeCartillaBase,
} from "./tipos";

export const FILTROS_MEDICA_INICIALES: FiltrosCartillaMedica = {
  texto: "",
  rubro: "todos",
  tipoServicio: "todos",
  especialidad: "todas",
  entidad: "todas",
  provincia: "todas",
  zona: "todas",
  localidad: "todas",
  red: "todas",
};

export const FILTROS_FARMACIAS_INICIALES: FiltrosFarmacias = {
  texto: "",
  entidad: "todas",
  provincia: "todas",
  localidad: "todas",
  red: "todas",
};

export function hayFiltrosMedicaActivos(f: FiltrosCartillaMedica): boolean {
  return (
    f.texto.trim().length > 0 ||
    f.rubro !== "todos" ||
    f.tipoServicio !== "todos" ||
    f.especialidad !== "todas" ||
    f.entidad !== "todas" ||
    f.provincia !== "todas" ||
    f.zona !== "todas" ||
    f.localidad !== "todas" ||
    f.red !== "todas"
  );
}

export function hayFiltrosFarmaciasActivos(f: FiltrosFarmacias): boolean {
  return (
    f.texto.trim().length > 0 ||
    f.entidad !== "todas" ||
    f.provincia !== "todas" ||
    f.localidad !== "todas" ||
    f.red !== "todas"
  );
}

function unicosOrdenados(valores: (string | null | undefined)[]): string[] {
  return [...new Set(valores.filter((v): v is string => Boolean(v && v.trim())))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
}

function coincideEntidad(s: SedeCartillaBase, entidad: FiltroEntidad): boolean {
  if (entidad === "todas") return true;
  if (entidad === "bienestar") return s.tieneBienestar;
  if (entidad === "pensando") return s.tienePensando;
  if (entidad === "ambas") return s.tieneBienestar && s.tienePensando;
  return !s.tieneBienestar && !s.tienePensando;
}

function coincideRed(s: SedeCartillaBase, redFiltro: string): boolean {
  if (redFiltro === FILTRO_SIN_RED) return s.red === null;
  if (redFiltro !== "todas") return s.red === redFiltro;
  return true;
}

function coincideTextoSede(s: SedeCartillaBase, consulta: string, incluirServicios: boolean): boolean {
  const limpia = normalizarTexto(consulta);
  if (!limpia) return true;

  const partes: (string | null | undefined)[] = [
    s.razonSocial,
    s.cuit,
    s.cuitDigitos,
    s.direccion,
    s.zona,
    s.localidad,
    s.provincia,
    s.telefono1,
    s.telefono2,
    s.planesBienestar,
    s.planesPensando,
    s.red,
    s.observaciones,
  ];
  if (incluirServicios) {
    for (const sv of s.servicios) {
      partes.push(sv.rubro, sv.tipoServicio, sv.especialidad);
    }
  }

  const corpus = normalizarTexto(partes.filter(Boolean).join(" "));
  const digitosConsulta = consulta.replace(/\D/g, "");
  const tokens = limpia.split(" ").filter(Boolean);

  return tokens.every((tok) => {
    if (corpus.includes(tok)) return true;
    const tokDigitos = tok.replace(/\D/g, "");
    if (tokDigitos.length >= 3 && s.cuitDigitos && s.cuitDigitos.includes(tokDigitos)) return true;
    return digitosConsulta.length >= 6 && s.cuitDigitos !== null && s.cuitDigitos.includes(digitosConsulta);
  });
}

function compararTextoOpcional(a: string | null, b: string | null): number {
  if (a && b) return a.localeCompare(b, "es");
  if (a) return -1;
  if (b) return 1;
  return 0;
}

function ordenarSedes<T extends SedeCartillaBase>(lista: T[], orden: OrdenCartilla): T[] {
  return lista.sort((a, b) => {
    if (orden === "nombre-desc") return b.razonSocial.localeCompare(a.razonSocial, "es");
    if (orden === "provincia") {
      const cmp = compararTextoOpcional(a.provincia, b.provincia);
      return cmp !== 0 ? cmp : a.razonSocial.localeCompare(b.razonSocial, "es");
    }
    if (orden === "localidad") {
      const cmp = compararTextoOpcional(a.localidad, b.localidad);
      return cmp !== 0 ? cmp : a.razonSocial.localeCompare(b.razonSocial, "es");
    }
    if (orden === "red") {
      const cmp = compararTextoOpcional(a.red, b.red);
      return cmp !== 0 ? cmp : a.razonSocial.localeCompare(b.razonSocial, "es");
    }
    return a.razonSocial.localeCompare(b.razonSocial, "es");
  });
}

export function extraerOpcionesCartillaMedica(
  sedes: SedeCartillaBase[],
  filtrosActuales?: Partial<FiltrosCartillaMedica>,
) {
  const todosServicios = sedes.flatMap((s) => s.servicios);
  const rubros = unicosOrdenados(todosServicios.map((sv) => sv.rubro));
  const tiposServicio = unicosOrdenados(
    todosServicios
      .filter((sv) => !filtrosActuales?.rubro || filtrosActuales.rubro === "todos" || sv.rubro === filtrosActuales.rubro)
      .map((sv) => sv.tipoServicio),
  );
  const especialidades = unicosOrdenados(
    todosServicios
      .filter((sv) => {
        if (filtrosActuales?.rubro && filtrosActuales.rubro !== "todos" && sv.rubro !== filtrosActuales.rubro) {
          return false;
        }
        if (
          filtrosActuales?.tipoServicio &&
          filtrosActuales.tipoServicio !== "todos" &&
          sv.tipoServicio !== filtrosActuales.tipoServicio
        ) {
          return false;
        }
        return true;
      })
      .map((sv) => sv.especialidad),
  );

  const redes = unicosOrdenados(sedes.map((s) => s.red));
  const haySinRed = sedes.some((s) => !s.red);
  const provincias = unicosOrdenados(sedes.map((s) => s.provincia));
  const sedesEnProvincia =
    filtrosActuales?.provincia && filtrosActuales.provincia !== "todas"
      ? sedes.filter((s) => s.provincia === filtrosActuales.provincia)
      : sedes;
  const zonas = unicosOrdenados(sedesEnProvincia.map((s) => s.zona));
  const localidades = unicosOrdenados(
    sedesEnProvincia
      .filter((s) => !filtrosActuales?.zona || filtrosActuales.zona === "todas" || s.zona === filtrosActuales.zona)
      .map((s) => s.localidad),
  );

  return { rubros, tiposServicio, especialidades, redes, haySinRed, provincias, zonas, localidades };
}

export function extraerOpcionesFarmacias(
  sedes: SedeCartillaBase[],
  filtrosActuales?: Partial<FiltrosFarmacias>,
) {
  const redes = unicosOrdenados(sedes.map((s) => s.red));
  const haySinRed = sedes.some((s) => !s.red);
  const provincias = unicosOrdenados(sedes.map((s) => s.provincia));
  const localidades = unicosOrdenados(
    sedes
      .filter(
        (s) =>
          !filtrosActuales?.provincia ||
          filtrosActuales.provincia === "todas" ||
          s.provincia === filtrosActuales.provincia,
      )
      .map((s) => s.localidad),
  );
  return { redes, haySinRed, provincias, localidades };
}

export function filtrarYOrdenarCartillaMedica<T extends SedeCartillaBase>(
  sedes: T[],
  filtros: FiltrosCartillaMedica,
  orden: OrdenCartilla,
): T[] {
  const filtrada = sedes.filter((s) => {
    if (!coincideEntidad(s, filtros.entidad)) return false;
    if (!coincideRed(s, filtros.red)) return false;
    if (filtros.provincia !== "todas" && s.provincia !== filtros.provincia) return false;
    if (filtros.zona !== "todas" && s.zona !== filtros.zona) return false;
    if (filtros.localidad !== "todas" && s.localidad !== filtros.localidad) return false;

    if (
      filtros.rubro !== "todos" ||
      filtros.tipoServicio !== "todos" ||
      filtros.especialidad !== "todas"
    ) {
      const tieneServicio = s.servicios.some((sv) => {
        if (filtros.rubro !== "todos" && sv.rubro !== filtros.rubro) return false;
        if (filtros.tipoServicio !== "todos" && sv.tipoServicio !== filtros.tipoServicio) return false;
        if (filtros.especialidad !== "todas" && sv.especialidad !== filtros.especialidad) return false;
        return true;
      });
      if (!tieneServicio) return false;
    }

    return coincideTextoSede(s, filtros.texto, true);
  });

  return ordenarSedes(filtrada, orden);
}

export function filtrarYOrdenarFarmacias<T extends SedeCartillaBase>(
  sedes: T[],
  filtros: FiltrosFarmacias,
  orden: OrdenCartilla,
): T[] {
  const filtrada = sedes.filter((s) => {
    if (!coincideEntidad(s, filtros.entidad)) return false;
    if (!coincideRed(s, filtros.red)) return false;
    if (filtros.provincia !== "todas" && s.provincia !== filtros.provincia) return false;
    if (filtros.localidad !== "todas" && s.localidad !== filtros.localidad) return false;
    return coincideTextoSede(s, filtros.texto, false);
  });

  return ordenarSedes(filtrada, orden);
}
