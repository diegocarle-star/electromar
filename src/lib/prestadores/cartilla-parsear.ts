// Parser puro del Excel de Cartilla médica y Farmacias:
// - Hoja médica (ej. "PENSANDO - BIENESTAR 2026"): agrupa filas por sede y deduplica servicios.
// - Hoja "FARMACIAS": limpia sufijos vacíos en dirección y deduplica farmacias.

import {
  esNoOVacio,
  limpiarCelda,
  normalizarCuit,
  normalizarEncabezado,
  normalizarProvincia,
  normalizarRed,
  normalizarRubroCartilla,
  normalizarTexto,
} from "./normalizar";
import type {
  HojaExcel,
  ResultadoParseoCartilla,
  SedeCartillaBase,
  ServicioCartilla,
} from "./tipos";

function filaVacia(fila: readonly unknown[]): boolean {
  return !fila || fila.every((c) => limpiarCelda(c) === null);
}

function buscarFilaEncabezado(filas: readonly (readonly unknown[])[], pistas: string[]): number {
  const limite = Math.min(filas.length, 10);
  for (let i = 0; i < limite; i++) {
    const enc = (filas[i] ?? []).map(normalizarEncabezado);
    const hits = pistas.filter((p) => enc.some((e) => e === p || e.includes(p))).length;
    if (hits >= 2) return i;
  }
  return 0;
}

function buscarColumna(enc: string[], candidatos: string[]): number {
  for (const c of candidatos) {
    const exacto = enc.indexOf(c);
    if (exacto >= 0) return exacto;
  }
  for (const c of candidatos) {
    const parcial = enc.findIndex((h) => h.includes(c));
    if (parcial >= 0) return parcial;
  }
  return -1;
}

function claveSede(
  razonSocial: string,
  direccion: string | null,
  localidad: string | null,
  provincia: string | null,
): string {
  return [
    normalizarTexto(razonSocial),
    normalizarTexto(direccion ?? ""),
    normalizarTexto(localidad ?? ""),
    normalizarTexto(provincia ?? ""),
  ].join("|");
}

function limpiarDireccionFarmacia(valor: unknown): string | null {
  const limpio = limpiarCelda(valor);
  if (!limpio) return null;
  const sinTelVacio = limpio.replace(/\s*-\s*tel\s*:\s*$/i, "").trim();
  return sinTelVacio.length > 0 ? sinTelVacio : null;
}

function esHojaMedica(hoja: HojaExcel): boolean {
  const nom = normalizarTexto(hoja.nombre);
  if (nom.includes("farmacia")) return false;
  if (nom.includes("pensando") && nom.includes("bienestar")) return true;
  return false;
}

function buscarHojaMedica(hojas: HojaExcel[]): HojaExcel | undefined {
  const porNombre = hojas.find(esHojaMedica);
  if (porNombre) return porNombre;
  // Fallback por columnas si le cambiaron el nombre a la solapa
  return hojas.find((h) => {
    if (normalizarTexto(h.nombre).includes("farmacia") || h.filas.length < 2) return false;
    const idx = buscarFilaEncabezado(h.filas, ["razon_social", "razon social", "especialidad", "rubro"]);
    const enc = (h.filas[idx] ?? []).map(normalizarEncabezado);
    const tieneNombre = enc.some((c) => c === "razon_social" || c === "razon social");
    const tieneServicio = enc.some((c) => c === "especialidad" || c === "rubro");
    return tieneNombre && tieneServicio;
  });
}

function buscarHojaFarmacias(hojas: HojaExcel[]): HojaExcel | undefined {
  const exacta = hojas.find((h) => normalizarTexto(h.nombre) === "farmacias");
  if (exacta) return exacta;
  return hojas.find((h) => normalizarTexto(h.nombre).includes("farmacia"));
}

function parsearHojaMedica(hoja: HojaExcel): {
  sedes: SedeCartillaBase[];
  filasOriginales: number;
  avisos: string[];
} {
  const avisos: string[] = [];
  if (hoja.filas.length < 2) return { sedes: [], filasOriginales: 0, avisos };

  const idxEnc = buscarFilaEncabezado(hoja.filas, ["razon_social", "razon social", "rubro", "especialidad", "direccion"]);
  const enc = (hoja.filas[idxEnc] ?? []).map(normalizarEncabezado);

  const colRazon = buscarColumna(enc, ["razon_social", "razon social", "prestador"]);
  const colCuit = buscarColumna(enc, ["cuit"]);
  const colRubro = buscarColumna(enc, ["rubro"]);
  const colTipoServicio = buscarColumna(enc, ["tipo de servicio", "tipo_servicio", "tipo servicio"]);
  const colEspecialidad = buscarColumna(enc, ["especialidad"]);
  const colDir = buscarColumna(enc, ["direccion", "domicilio"]);
  const colZona = buscarColumna(enc, ["zona"]);
  const colLocalidad = buscarColumna(enc, ["localidad"]);
  const colProvincia = buscarColumna(enc, ["provincia", "provinica"]);
  const colTel1 = buscarColumna(enc, ["telefono1", "telefono 1", "telefono"]);
  const colTel2 = buscarColumna(enc, ["telefono 2", "telefono2"]);
  const colPlanBs = buscarColumna(enc, ["plan bienestar", "planes bienestar salud", "planes bienestar", "bienestar"]);
  const colPlanPs = buscarColumna(enc, ["plan pensando", "planes pensando", "pensando"]);
  const colRed = buscarColumna(enc, ["red"]);

  if (colRazon < 0) {
    avisos.push(`La hoja "${hoja.nombre}" no tiene la columna razon_social.`);
    return { sedes: [], filasOriginales: 0, avisos };
  }

  const mapa = new Map<string, { sede: SedeCartillaBase; serviciosVistos: Set<string> }>();
  let filasOriginales = 0;

  for (let i = idxEnc + 1; i < hoja.filas.length; i++) {
    const r = hoja.filas[i] ?? [];
    if (filaVacia(r)) continue;

    const razonSocial = limpiarCelda(r[colRazon]);
    if (!razonSocial) continue;
    filasOriginales++;

    const direccion = colDir >= 0 ? limpiarCelda(r[colDir]) : null;
    const localidad = colLocalidad >= 0 ? limpiarCelda(r[colLocalidad]) : null;
    const provincia = colProvincia >= 0 ? normalizarProvincia(r[colProvincia]) : null;
    const zona = colZona >= 0 ? limpiarCelda(r[colZona]) : null;
    const telefono1 = colTel1 >= 0 ? limpiarCelda(r[colTel1]) : null;
    const telefono2 = colTel2 >= 0 ? limpiarCelda(r[colTel2]) : null;
    const planesBienestar = colPlanBs >= 0 ? limpiarCelda(r[colPlanBs]) : null;
    const planesPensando = colPlanPs >= 0 ? limpiarCelda(r[colPlanPs]) : null;
    const red = colRed >= 0 ? normalizarRed(r[colRed]) : null;
    const { cuit, cuitDigitos } = colCuit >= 0 ? normalizarCuit(r[colCuit]) : { cuit: null, cuitDigitos: null };

    const rubro = colRubro >= 0 ? normalizarRubroCartilla(r[colRubro]) : null;
    const tipoServicio = colTipoServicio >= 0 ? limpiarCelda(r[colTipoServicio]) : null;
    const especialidad = colEspecialidad >= 0 ? limpiarCelda(r[colEspecialidad]) : null;

    const key = claveSede(razonSocial, direccion, localidad, provincia);
    let entrada = mapa.get(key);
    if (!entrada) {
      entrada = {
        sede: {
          tipo: "medica",
          origen: "cartilla",
          prestadorId: null,
          razonSocial: razonSocial.slice(0, 200),
          cuit,
          cuitDigitos,
          cuitOrigen: cuit ? "archivo" : null,
          direccion,
          zona,
          localidad,
          provincia,
          telefono1,
          telefono2,
          planesBienestar,
          planesPensando,
          tieneBienestar: !esNoOVacio(planesBienestar),
          tienePensando: !esNoOVacio(planesPensando),
          red,
          servicios: [],
          observaciones: null,
        },
        serviciosVistos: new Set<string>(),
      };
      mapa.set(key, entrada);
    } else {
      const s = entrada.sede;
      if (!s.cuit && cuit) {
        s.cuit = cuit;
        s.cuitDigitos = cuitDigitos;
        s.cuitOrigen = "archivo";
      }
      if (!s.zona && zona) s.zona = zona;
      if (!s.telefono1 && telefono1) s.telefono1 = telefono1;
      if (!s.telefono2 && telefono2) s.telefono2 = telefono2;
      if (!s.planesBienestar && planesBienestar) s.planesBienestar = planesBienestar;
      if (!s.planesPensando && planesPensando) s.planesPensando = planesPensando;
      if (!esNoOVacio(planesBienestar)) s.tieneBienestar = true;
      if (!esNoOVacio(planesPensando)) s.tienePensando = true;
      if (!s.red && red) s.red = red;
    }

    if (rubro || tipoServicio || especialidad) {
      const svcKey = [
        normalizarTexto(rubro ?? ""),
        normalizarTexto(tipoServicio ?? ""),
        normalizarTexto(especialidad ?? ""),
      ].join("|");
      if (!entrada.serviciosVistos.has(svcKey)) {
        entrada.serviciosVistos.add(svcKey);
        const nuevoSvc: ServicioCartilla = { rubro, tipoServicio, especialidad };
        entrada.sede.servicios.push(nuevoSvc);
      }
    }
  }

  return {
    sedes: [...mapa.values()].map((e) => e.sede),
    filasOriginales,
    avisos,
  };
}

function parsearHojaFarmacias(hoja: HojaExcel): {
  sedes: SedeCartillaBase[];
  filasOriginales: number;
  avisos: string[];
} {
  const avisos: string[] = [];
  if (hoja.filas.length < 2) return { sedes: [], filasOriginales: 0, avisos };

  const idxEnc = buscarFilaEncabezado(hoja.filas, ["razon_social", "razon social", "direccion", "localidad", "provincia"]);
  const enc = (hoja.filas[idxEnc] ?? []).map(normalizarEncabezado);

  const colRazon = buscarColumna(enc, ["razon_social", "razon social", "farmacia"]);
  const colCuit = buscarColumna(enc, ["cuit"]);
  const colLocalidad = buscarColumna(enc, ["localidad"]);
  const colDir = buscarColumna(enc, ["direccion", "domicilio"]);
  const colTel1 = buscarColumna(enc, ["telefono1", "telefono 1", "telefono"]);
  const colTel2 = buscarColumna(enc, ["telefono 2", "telefono2"]);
  const colProvincia = buscarColumna(enc, ["provincia", "provinica"]);
  const colPlanPs = buscarColumna(enc, ["planes pensando", "plan pensando", "pensando"]);
  const colPlanBs = buscarColumna(enc, ["planes bienestar salud", "planes bienestar", "plan bienestar", "bienestar"]);
  const colRed = buscarColumna(enc, ["red"]);

  if (colRazon < 0) {
    avisos.push(`La hoja "${hoja.nombre}" no tiene la columna razon_social.`);
    return { sedes: [], filasOriginales: 0, avisos };
  }

  const mapa = new Map<string, SedeCartillaBase>();
  let filasOriginales = 0;

  for (let i = idxEnc + 1; i < hoja.filas.length; i++) {
    const r = hoja.filas[i] ?? [];
    if (filaVacia(r)) continue;

    const razonSocial = limpiarCelda(r[colRazon]);
    if (!razonSocial) continue;
    filasOriginales++;

    const direccion = colDir >= 0 ? limpiarDireccionFarmacia(r[colDir]) : null;
    const localidad = colLocalidad >= 0 ? limpiarCelda(r[colLocalidad]) : null;
    const provincia = colProvincia >= 0 ? normalizarProvincia(r[colProvincia]) : null;
    const telefono1 = colTel1 >= 0 ? limpiarCelda(r[colTel1]) : null;
    const telefono2 = colTel2 >= 0 ? limpiarCelda(r[colTel2]) : null;
    const planesPensando = colPlanPs >= 0 ? limpiarCelda(r[colPlanPs]) : null;
    const planesBienestar = colPlanBs >= 0 ? limpiarCelda(r[colPlanBs]) : null;
    const red = colRed >= 0 ? normalizarRed(r[colRed]) : null;
    const { cuit, cuitDigitos } = colCuit >= 0 ? normalizarCuit(r[colCuit]) : { cuit: null, cuitDigitos: null };

    const key = claveSede(razonSocial, direccion, localidad, provincia);
    const existente = mapa.get(key);
    if (!existente) {
      mapa.set(key, {
        tipo: "farmacia",
        origen: "cartilla",
        prestadorId: null,
        razonSocial: razonSocial.slice(0, 200),
        cuit,
        cuitDigitos,
        cuitOrigen: cuit ? "archivo" : null,
        direccion,
        zona: null,
        localidad,
        provincia,
        telefono1,
        telefono2,
        planesBienestar,
        planesPensando,
        tieneBienestar: !esNoOVacio(planesBienestar),
        tienePensando: !esNoOVacio(planesPensando),
        red,
        servicios: [],
        observaciones: null,
      });
    } else {
      if (!existente.cuit && cuit) {
        existente.cuit = cuit;
        existente.cuitDigitos = cuitDigitos;
        existente.cuitOrigen = "archivo";
      }
      if (!existente.telefono1 && telefono1) existente.telefono1 = telefono1;
      if (!existente.telefono2 && telefono2) existente.telefono2 = telefono2;
      if (!existente.planesBienestar && planesBienestar) existente.planesBienestar = planesBienestar;
      if (!existente.planesPensando && planesPensando) existente.planesPensando = planesPensando;
      if (!esNoOVacio(planesBienestar)) existente.tieneBienestar = true;
      if (!esNoOVacio(planesPensando)) existente.tienePensando = true;
      if (!existente.red && red) existente.red = red;
    }
  }

  return {
    sedes: [...mapa.values()],
    filasOriginales,
    avisos,
  };
}

/**
 * Parsea el Excel oficial de Cartilla (médica y/o farmacias).
 * Si falta una de las dos hojas, procesa la que esté presente y deja aviso.
 */
export function parsearExcelCartilla(hojas: HojaExcel[]): ResultadoParseoCartilla {
  const avisos: string[] = [];
  const hojaMedica = buscarHojaMedica(hojas);
  const hojaFarmacias = buscarHojaFarmacias(hojas);

  if (!hojaMedica) avisos.push("No se encontró la hoja de Cartilla médica (ej. PENSANDO - BIENESTAR 2026).");
  if (!hojaFarmacias) avisos.push("No se encontró la hoja FARMACIAS.");

  const resMed = hojaMedica ? parsearHojaMedica(hojaMedica) : { sedes: [], filasOriginales: 0, avisos: [] };
  const resFarm = hojaFarmacias ? parsearHojaFarmacias(hojaFarmacias) : { sedes: [], filasOriginales: 0, avisos: [] };
  avisos.push(...resMed.avisos, ...resFarm.avisos);

  return {
    sedesMedicas: resMed.sedes,
    farmacias: resFarm.sedes,
    resumen: {
      filasMedicasOriginales: resMed.filasOriginales,
      sedesMedicas: resMed.sedes.length,
      filasFarmaciasOriginales: resFarm.filasOriginales,
      farmacias: resFarm.sedes.length,
      avisos,
    },
  };
}
