"use server";

import { revalidatePath } from "next/cache";
import { exigirEditarPrestadores } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  derivarEntidadesDesdePlanes,
  esNoOVacio,
  limpiarCelda,
  normalizarCuit,
  normalizarProvincia,
  normalizarRed,
} from "@/lib/prestadores/normalizar";
import { TEXTOS } from "@/lib/prestadores/textos";
import type {
  PrestadorBase,
  SedeCartillaBase,
  ServicioCartilla,
  TipoCartilla,
} from "@/lib/prestadores/tipos";

type ResultadoImportar =
  | { ok: true; cantidad: number; importadoEn: string }
  | { ok: false; error: string };

type ResultadoId =
  | { ok: true; id: number }
  | { ok: false; error: string };

type ResultadoOk =
  | { ok: true }
  | { ok: false; error: string };

export type EntradaPrestador = {
  nombre: string;
  razonSocial?: string;
  cuit?: string;
  bienestarSalud?: string;
  pensandoSalud?: string;
  planesTexto?: string;
  red?: string;
  zona?: string;
  localidad?: string;
  provincia?: string;
  direccion?: string;
  distrito?: string;
  codigoPrestador?: string;
  convenio?: string;
  usuarioPresmed?: string;
  plazoPago?: string;
  telefonos?: string;
  mails?: string;
  mailConvenios?: string;
  mailFacturacion?: string;
  mailPagos?: string;
  mailAutorizaciones?: string;
  mailInternacion?: string;
  banco?: string;
  cbu?: string;
  ultimoAumento?: string;
  contratoPensando?: string;
  ambasFirmas?: string;
  cartaAdhesion?: string;
  normasBs?: string;
  normasPs?: string;
  observaciones?: string;
  publicaEnCartilla?: boolean;
};

export type EntradaSedeCartilla = {
  tipo: TipoCartilla;
  prestadorId?: number | null;
  razonSocial: string;
  cuit?: string;
  direccion?: string;
  zona?: string;
  localidad?: string;
  provincia?: string;
  telefono1?: string;
  telefono2?: string;
  planesBienestar?: string;
  planesPensando?: string;
  red?: string;
  servicios?: ServicioCartilla[];
  observaciones?: string;
};

function mensajeDeError(mensajeDb: string): string {
  for (const [codigo, texto] of Object.entries(TEXTOS.erroresRpc)) {
    if (codigo !== "generico" && mensajeDb.includes(codigo)) return texto;
  }
  return TEXTOS.erroresRpc.generico;
}

function armarPayloadPrestador(entrada: EntradaPrestador): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } {
  const nombre = limpiarCelda(entrada.nombre);
  if (!nombre) return { ok: false, error: TEXTOS.nuevo.errorNombre };
  if (nombre.length > 200) return { ok: false, error: TEXTOS.erroresRpc.nombre_invalido };

  const { cuit, cuitDigitos } = normalizarCuit(entrada.cuit);
  const bienestarSalud = limpiarCelda(entrada.bienestarSalud);
  const pensandoSalud = limpiarCelda(entrada.pensandoSalud);
  const planesTexto = limpiarCelda(entrada.planesTexto);
  const derivados = derivarEntidadesDesdePlanes(planesTexto);
  const tieneBienestar = !esNoOVacio(bienestarSalud) || derivados.tieneBienestar;
  const tienePensando = !esNoOVacio(pensandoSalud) || derivados.tienePensando;

  return {
    ok: true,
    payload: {
      nombre,
      razon_social: limpiarCelda(entrada.razonSocial),
      cuit,
      cuit_digitos: cuitDigitos,
      bienestar_salud: bienestarSalud,
      pensando_salud: pensandoSalud,
      tiene_bienestar: tieneBienestar,
      tiene_pensando: tienePensando,
      planes_texto: planesTexto,
      red: normalizarRed(entrada.red),
      zona: limpiarCelda(entrada.zona),
      localidad: limpiarCelda(entrada.localidad),
      provincia: normalizarProvincia(entrada.provincia),
      direccion: limpiarCelda(entrada.direccion),
      distrito: limpiarCelda(entrada.distrito),
      codigo_prestador: limpiarCelda(entrada.codigoPrestador),
      convenio: limpiarCelda(entrada.convenio),
      usuario_presmed: limpiarCelda(entrada.usuarioPresmed),
      plazo_pago: limpiarCelda(entrada.plazoPago),
      telefonos: limpiarCelda(entrada.telefonos),
      mails: limpiarCelda(entrada.mails),
      mail_convenios: limpiarCelda(entrada.mailConvenios),
      mail_facturacion: limpiarCelda(entrada.mailFacturacion),
      mail_pagos: limpiarCelda(entrada.mailPagos),
      mail_autorizaciones: limpiarCelda(entrada.mailAutorizaciones),
      mail_internacion: limpiarCelda(entrada.mailInternacion),
      banco: limpiarCelda(entrada.banco),
      cbu: limpiarCelda(entrada.cbu),
      ultimo_aumento: limpiarCelda(entrada.ultimoAumento),
      contrato_pensando: limpiarCelda(entrada.contratoPensando),
      ambas_firmas: limpiarCelda(entrada.ambasFirmas),
      carta_adhesion: limpiarCelda(entrada.cartaAdhesion),
      normas_bs: limpiarCelda(entrada.normasBs),
      normas_ps: limpiarCelda(entrada.normasPs),
      observaciones: String(entrada.observaciones ?? "").trim().slice(0, 500) || null,
      publica_en_cartilla: entrada.publicaEnCartilla ?? true,
    },
  };
}

/**
 * Reemplaza el listado vigente de prestadores importados desde Excel (conserva
 * los cargados o editados manualmente). Solo con permiso edita_prestadores.
 */
export async function importarPrestadores(
  archivoNombre: string,
  filas: PrestadorBase[],
): Promise<ResultadoImportar> {
  await exigirEditarPrestadores();

  const nombreLimpio = String(archivoNombre ?? "").trim().slice(0, 200);
  if (!nombreLimpio) return { ok: false, error: TEXTOS.erroresRpc.archivo_invalido };
  if (!Array.isArray(filas) || filas.length === 0) return { ok: false, error: TEXTOS.erroresRpc.sin_filas };
  if (filas.length > 2000) return { ok: false, error: TEXTOS.erroresRpc.demasiadas_filas };

  const payload = filas.map((f) => ({
    origen: f.origen,
    nombre: f.nombre,
    razon_social: f.razonSocial,
    cuit: f.cuit,
    cuit_digitos: f.cuitDigitos,
    bienestar_salud: f.bienestarSalud,
    pensando_salud: f.pensandoSalud,
    tiene_bienestar: f.tieneBienestar,
    tiene_pensando: f.tienePensando,
    planes_texto: f.planesTexto,
    red: f.red,
    zona: f.zona,
    localidad: f.localidad,
    provincia: f.provincia,
    direccion: f.direccion,
    distrito: f.distrito,
    codigo_prestador: f.codigoPrestador,
    convenio: f.convenio,
    usuario_presmed: f.usuarioPresmed,
    plazo_pago: f.plazoPago,
    telefonos: f.telefonos,
    mails: f.mails,
    ultimo_aumento: f.ultimoAumento,
    contrato_pensando: f.contratoPensando,
    ambas_firmas: f.ambasFirmas,
    carta_adhesion: f.cartaAdhesion,
    normas_bs: f.normasBs,
    normas_ps: f.normasPs,
    observaciones: f.observaciones,
    publica_en_cartilla: f.publicaEnCartilla,
  }));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prestadores_reemplazar", {
    p_archivo: nombreLimpio,
    p_filas: payload,
  });

  if (error) {
    console.error("Error al importar prestadores:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  const res = (data ?? {}) as { cantidad?: number; importado_en?: string };
  revalidatePath("/herramientas/prestadores");
  return {
    ok: true,
    cantidad: typeof res.cantidad === "number" ? res.cantidad : filas.length,
    importadoEn: typeof res.importado_en === "string" ? res.importado_en : new Date().toISOString(),
  };
}

/** Crea un prestador manualmente. Solo con permiso edita_prestadores. */
export async function crearPrestador(entrada: EntradaPrestador): Promise<ResultadoId> {
  await exigirEditarPrestadores();

  const armado = armarPayloadPrestador(entrada);
  if (!armado.ok) return armado;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prestador_crear", { p_datos: armado.payload });

  if (error) {
    console.error("Error al crear prestador:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true, id: Number(data) };
}

/** Edita un prestador existente y sus observaciones. Solo con permiso edita_prestadores. */
export async function editarPrestador(id: number, entrada: EntradaPrestador): Promise<ResultadoId> {
  await exigirEditarPrestadores();

  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: TEXTOS.erroresRpc.prestador_no_encontrado };

  const armado = armarPayloadPrestador(entrada);
  if (!armado.ok) return armado;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prestador_editar", { p_id: id, p_datos: armado.payload });

  if (error) {
    console.error("Error al editar prestador:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true, id: Number(data) };
}

/** Elimina un prestador del listado. Solo con permiso edita_prestadores. */
export async function eliminarPrestador(id: number): Promise<ResultadoOk> {
  await exigirEditarPrestadores();

  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: TEXTOS.erroresRpc.prestador_no_encontrado };

  const supabase = await createClient();
  const { error } = await supabase.rpc("prestador_eliminar", { p_id: id });

  if (error) {
    console.error("Error al eliminar prestador:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true };
}

// --- Acciones de Cartilla médica y Farmacias ---

type ResultadoImportarCartilla =
  | {
      ok: true;
      cantidadMedica: number;
      cantidadFarmacias: number;
      cuitsArchivo: number;
      cuitsIndividual: number;
      cuitsRed: number;
      sinCuit: number;
      importadoEn: string;
    }
  | { ok: false; error: string };

function limpiarServicios(servicios: ServicioCartilla[] | undefined): ServicioCartilla[] {
  if (!Array.isArray(servicios)) return [];
  const salida: ServicioCartilla[] = [];
  for (const s of servicios.slice(0, 300)) {
    const rubro = limpiarCelda(s?.rubro);
    const tipoServicio = limpiarCelda(s?.tipoServicio);
    const especialidad = limpiarCelda(s?.especialidad);
    if (!rubro && !tipoServicio && !especialidad) continue;
    salida.push({ rubro, tipoServicio, especialidad });
  }
  return salida;
}

function armarPayloadSede(
  entrada: EntradaSedeCartilla,
): { ok: true; payload: Record<string, unknown> } | { ok: false; error: string } {
  const razonSocial = limpiarCelda(entrada.razonSocial);
  if (!razonSocial) return { ok: false, error: TEXTOS.cartilla.formulario.errorNombre };
  if (razonSocial.length > 200) return { ok: false, error: TEXTOS.erroresRpc.nombre_invalido };

  const { cuit, cuitDigitos } = normalizarCuit(entrada.cuit);
  const planesBienestar = limpiarCelda(entrada.planesBienestar);
  const planesPensando = limpiarCelda(entrada.planesPensando);
  const prestadorId =
    typeof entrada.prestadorId === "number" && Number.isInteger(entrada.prestadorId) && entrada.prestadorId > 0
      ? entrada.prestadorId
      : null;

  return {
    ok: true,
    payload: {
      tipo: entrada.tipo,
      prestador_id: prestadorId,
      razon_social: razonSocial,
      cuit,
      cuit_digitos: cuitDigitos,
      direccion: limpiarCelda(entrada.direccion),
      zona: limpiarCelda(entrada.zona),
      localidad: limpiarCelda(entrada.localidad),
      provincia: normalizarProvincia(entrada.provincia),
      telefono1: limpiarCelda(entrada.telefono1),
      telefono2: limpiarCelda(entrada.telefono2),
      planes_bienestar: planesBienestar,
      planes_pensando: planesPensando,
      tiene_bienestar: !esNoOVacio(planesBienestar),
      tiene_pensando: !esNoOVacio(planesPensando),
      red: normalizarRed(entrada.red),
      servicios: entrada.tipo === "medica" ? limpiarServicios(entrada.servicios) : [],
      observaciones: String(entrada.observaciones ?? "").trim().slice(0, 500) || null,
    },
  };
}

/**
 * Reemplaza sedes importadas de Cartilla médica y/o Farmacias desde Excel
 * (conserva manuales y editadas manualmente). Exige edita_prestadores.
 */
export async function importarCartilla(
  archivoNombre: string,
  sedes: SedeCartillaBase[],
): Promise<ResultadoImportarCartilla> {
  await exigirEditarPrestadores();

  const nombreLimpio = String(archivoNombre ?? "").trim().slice(0, 200);
  if (!nombreLimpio) return { ok: false, error: TEXTOS.erroresRpc.archivo_invalido };
  if (!Array.isArray(sedes) || sedes.length === 0) return { ok: false, error: TEXTOS.erroresRpc.sin_filas };
  if (sedes.length > 5000) return { ok: false, error: TEXTOS.erroresRpc.demasiadas_filas };

  const payload = sedes.map((s) => ({
    tipo: s.tipo,
    prestador_id: s.prestadorId,
    razon_social: s.razonSocial,
    cuit: s.cuit,
    cuit_digitos: s.cuitDigitos,
    cuit_origen: s.cuitOrigen,
    direccion: s.direccion,
    zona: s.zona,
    localidad: s.localidad,
    provincia: s.provincia,
    telefono1: s.telefono1,
    telefono2: s.telefono2,
    planes_bienestar: s.planesBienestar,
    planes_pensando: s.planesPensando,
    tiene_bienestar: s.tieneBienestar,
    tiene_pensando: s.tienePensando,
    red: s.red,
    servicios: s.tipo === "medica" ? limpiarServicios(s.servicios) : [],
    observaciones: s.observaciones,
  }));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cartilla_reemplazar", {
    p_archivo: nombreLimpio,
    p_sedes: payload,
  });

  if (error) {
    console.error("Error al importar cartilla:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  const res = (data ?? {}) as Record<string, unknown>;
  revalidatePath("/herramientas/prestadores");
  return {
    ok: true,
    cantidadMedica: Number(res.cantidad_medica ?? 0),
    cantidadFarmacias: Number(res.cantidad_farmacias ?? 0),
    cuitsArchivo: Number(res.cuits_archivo ?? 0),
    cuitsIndividual: Number(res.cuits_individual ?? 0),
    cuitsRed: Number(res.cuits_red ?? 0),
    sinCuit: Number(res.sin_cuit ?? 0),
    importadoEn: typeof res.importado_en === "string" ? res.importado_en : new Date().toISOString(),
  };
}

/** Crea una sede médica o farmacia manualmente. Exige edita_prestadores. */
export async function crearSedeCartilla(entrada: EntradaSedeCartilla): Promise<ResultadoId> {
  await exigirEditarPrestadores();

  const armado = armarPayloadSede(entrada);
  if (!armado.ok) return armado;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cartilla_sede_crear", { p_datos: armado.payload });

  if (error) {
    console.error("Error al crear sede de cartilla:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true, id: Number(data) };
}

/** Edita una sede médica o farmacia existente. Exige edita_prestadores. */
export async function editarSedeCartilla(id: number, entrada: EntradaSedeCartilla): Promise<ResultadoId> {
  await exigirEditarPrestadores();

  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: TEXTOS.erroresRpc.sede_no_encontrada };

  const armado = armarPayloadSede(entrada);
  if (!armado.ok) return armado;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cartilla_sede_editar", {
    p_id: id,
    p_datos: armado.payload,
  });

  if (error) {
    console.error("Error al editar sede de cartilla:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true, id: Number(data) };
}

/** Elimina una sede médica o farmacia (deja BAJA en cartilla_abm). Exige edita_prestadores. */
export async function eliminarSedeCartilla(id: number): Promise<ResultadoOk> {
  await exigirEditarPrestadores();

  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: TEXTOS.erroresRpc.sede_no_encontrada };

  const supabase = await createClient();
  const { error } = await supabase.rpc("cartilla_sede_eliminar", { p_id: id });

  if (error) {
    console.error("Error al eliminar sede de cartilla:", error.code);
    return { ok: false, error: mensajeDeError(error.message) };
  }

  revalidatePath("/herramientas/prestadores");
  return { ok: true };
}
