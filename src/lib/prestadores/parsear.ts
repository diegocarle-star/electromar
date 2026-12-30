// Parser puro del Excel "RELEVAMIENTO GENERAL DE PRESTADORES".
// Desde el 23/12/2026 lee únicamente la solapa PRESTADORES: FECLIBA y ACLINOR
// ahora se gestionan dentro de la Cartilla médica.

import {
  esNoOVacio,
  limpiarCelda,
  normalizarCuit,
  normalizarEncabezado,
  normalizarProvincia,
  normalizarRed,
  normalizarTexto,
  parsearPublicaEnCartilla,
} from "./normalizar";
import type { HojaExcel, PrestadorBase, ResultadoParseo } from "./tipos";

function buscarHoja(hojas: HojaExcel[], nombreBuscado: string): HojaExcel | undefined {
  const clave = normalizarTexto(nombreBuscado);
  return hojas.find((h) => normalizarTexto(h.nombre) === clave);
}

function filaVacia(fila: readonly unknown[]): boolean {
  return !fila || fila.every((c) => limpiarCelda(c) === null);
}

function buscarFilaEncabezado(filas: readonly (readonly unknown[])[], coincidenciasMinimas: string[]): number {
  const limite = Math.min(filas.length, 10);
  for (let i = 0; i < limite; i++) {
    const encabezados = (filas[i] ?? []).map(normalizarEncabezado);
    const hits = coincidenciasMinimas.filter((c) => encabezados.includes(c)).length;
    if (hits >= Math.min(2, coincidenciasMinimas.length)) return i;
  }
  return 0;
}

function parsearHojaPrestadores(hoja: HojaExcel): { filas: PrestadorBase[]; avisos: string[] } {
  const avisos: string[] = [];
  if (hoja.filas.length < 2) return { filas: [], avisos };

  const idxEnc = buscarFilaEncabezado(hoja.filas, ["prestador", "cuit", "bienestar salud", "pensando salud"]);
  const enc = (hoja.filas[idxEnc] ?? []).map(normalizarEncabezado);

  // Atención: la hoja tiene DOS columnas tituladas "PRESTADOR":
  // la primera es el nombre y la segunda es el código de prestador (Presmed).
  const indicesPrestador = enc.reduce<number[]>((acc, h, i) => {
    if (h === "prestador") acc.push(i);
    return acc;
  }, []);

  const colNombre = indicesPrestador[0] ?? -1;
  const colCodigo = indicesPrestador[1] ?? enc.findIndex((h) => h === "codigo prestador" || h === "cod prestador");
  const colCuit = enc.indexOf("cuit");
  const colBienestar = enc.indexOf("bienestar salud");
  const colPensando = enc.indexOf("pensando salud");
  const colRed = enc.indexOf("red");
  const colZona = enc.indexOf("zona");
  // Tolerante al typo "PROVINICA" del relevamiento real
  const colProvincia = enc.findIndex((h) => h === "provincia" || h === "provinica");
  const colConvenio = enc.indexOf("convenio");
  const colUsuario = enc.indexOf("usuario presmed");
  const colPlazo = enc.indexOf("plazo de pago");
  const colObs = enc.indexOf("observaciones");
  const colPublica = enc.findIndex(
    (h) =>
      h === "publica en cartilla" ||
      h === "publica cartilla" ||
      h === "publica" ||
      h === "publico" ||
      h === "cartilla",
  );

  if (colNombre < 0) {
    avisos.push("La hoja PRESTADORES no tiene la columna PRESTADOR.");
    return { filas: [], avisos };
  }

  const resultado: PrestadorBase[] = [];
  for (let i = idxEnc + 1; i < hoja.filas.length; i++) {
    const r = hoja.filas[i] ?? [];
    if (filaVacia(r)) continue;

    const nombre = limpiarCelda(r[colNombre]);
    if (!nombre) continue;

    const { cuit, cuitDigitos } = colCuit >= 0 ? normalizarCuit(r[colCuit]) : { cuit: null, cuitDigitos: null };
    const bienestarSalud = colBienestar >= 0 ? limpiarCelda(r[colBienestar]) : null;
    const pensandoSalud = colPensando >= 0 ? limpiarCelda(r[colPensando]) : null;
    const publicaEnCartilla = colPublica >= 0 ? parsearPublicaEnCartilla(r[colPublica]) : true;

    resultado.push({
      origen: "prestadores",
      nombre,
      razonSocial: null,
      cuit,
      cuitDigitos,
      bienestarSalud,
      pensandoSalud,
      tieneBienestar: !esNoOVacio(bienestarSalud),
      tienePensando: !esNoOVacio(pensandoSalud),
      planesTexto: null,
      red: colRed >= 0 ? normalizarRed(r[colRed]) : null,
      zona: colZona >= 0 ? limpiarCelda(r[colZona]) : null,
      localidad: null,
      provincia: colProvincia >= 0 ? normalizarProvincia(r[colProvincia]) : null,
      direccion: null,
      distrito: null,
      codigoPrestador: colCodigo >= 0 ? limpiarCelda(r[colCodigo]) : null,
      convenio: colConvenio >= 0 ? limpiarCelda(r[colConvenio]) : null,
      usuarioPresmed: colUsuario >= 0 ? limpiarCelda(r[colUsuario]) : null,
      plazoPago: colPlazo >= 0 ? limpiarCelda(r[colPlazo]) : null,
      telefonos: null,
      mails: null,
      mailConvenios: null,
      mailFacturacion: null,
      mailPagos: null,
      mailAutorizaciones: null,
      mailInternacion: null,
      banco: null,
      cbu: null,
      ultimoAumento: null,
      contratoPensando: null,
      ambasFirmas: null,
      cartaAdhesion: null,
      normasBs: null,
      normasPs: null,
      observaciones: colObs >= 0 ? limpiarCelda(r[colObs]) : null,
      publicaEnCartilla,
    });
  }

  return { filas: resultado, avisos };
}

/**
 * Parsea únicamente la hoja PRESTADORES del relevamiento general.
 * Las hojas FECLIBA y ACLINOR se ignoran porque pasaron a la Cartilla médica.
 */
export function parsearExcelPrestadores(hojas: HojaExcel[]): ResultadoParseo {
  const avisos: string[] = [];
  const hojaPrestadores = buscarHoja(hojas, "PRESTADORES");

  if (!hojaPrestadores) {
    avisos.push("No se encontró la hoja PRESTADORES.");
  }

  const base = hojaPrestadores ? parsearHojaPrestadores(hojaPrestadores) : { filas: [], avisos: [] };
  avisos.push(...base.avisos);

  return {
    filas: base.filas,
    resumen: {
      total: base.filas.length,
      desdePrestadores: base.filas.length,
      feclibaEnriquecidos: 0,
      feclibaNuevos: 0,
      aclinor: 0,
      avisos,
    },
  };
}
