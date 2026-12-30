import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  CambioAbm,
  CuitOrigen,
  ImportacionCartilla,
  ImportacionPrestadores,
  OrigenCartilla,
  OrigenPrestador,
  Prestador,
  RegistroAbm,
  RegistroAbmCartilla,
  SedeCartilla,
  ServicioCartilla,
  TipoAbm,
  TipoCartilla,
} from "@/lib/prestadores/tipos";

type FilaPrestadorDb = {
  id: number;
  orden: number;
  origen: string;
  nombre: string;
  razon_social: string | null;
  cuit: string | null;
  cuit_digitos: string | null;
  bienestar_salud: string | null;
  pensando_salud: string | null;
  tiene_bienestar: boolean;
  tiene_pensando: boolean;
  planes_texto: string | null;
  red: string | null;
  zona: string | null;
  localidad: string | null;
  provincia: string | null;
  direccion: string | null;
  distrito: string | null;
  codigo_prestador: string | null;
  convenio: string | null;
  usuario_presmed: string | null;
  plazo_pago: string | null;
  telefonos: string | null;
  mails: string | null;
  mail_convenios: string | null;
  mail_facturacion: string | null;
  mail_pagos: string | null;
  mail_autorizaciones: string | null;
  mail_internacion: string | null;
  banco: string | null;
  cbu: string | null;
  ultimo_aumento: string | null;
  contrato_pensando: string | null;
  ambas_firmas: string | null;
  carta_adhesion: string | null;
  normas_bs: string | null;
  normas_ps: string | null;
  observaciones: string | null;
  publica_en_cartilla?: boolean | null;
  editado_manualmente?: boolean;
  actualizado_en?: string | null;
};

type FilaImportacionDb = {
  id: number;
  archivo_nombre: string;
  cantidad: number;
  importado_por_nombre: string;
  importado_en: string;
};

type FilaAbmDb = {
  id: number;
  prestador_id: number | null;
  tipo: string;
  codigo_prestador: string | null;
  convenio: string | null;
  prestador_nombre: string;
  cuit: string | null;
  cambios: unknown;
  resumen: string;
  usuario_nombre: string;
  creado_en: string;
};

function mapearPrestador(f: FilaPrestadorDb): Prestador {
  return {
    id: f.id,
    orden: f.orden,
    origen: f.origen as OrigenPrestador,
    nombre: f.nombre,
    razonSocial: f.razon_social,
    cuit: f.cuit,
    cuitDigitos: f.cuit_digitos,
    bienestarSalud: f.bienestar_salud,
    pensandoSalud: f.pensando_salud,
    tieneBienestar: f.tiene_bienestar,
    tienePensando: f.tiene_pensando,
    planesTexto: f.planes_texto,
    red: f.red,
    zona: f.zona,
    localidad: f.localidad,
    provincia: f.provincia,
    direccion: f.direccion,
    distrito: f.distrito,
    codigoPrestador: f.codigo_prestador,
    convenio: f.convenio,
    usuarioPresmed: f.usuario_presmed,
    plazoPago: f.plazo_pago,
    telefonos: f.telefonos,
    mails: f.mails,
    mailConvenios: f.mail_convenios,
    mailFacturacion: f.mail_facturacion,
    mailPagos: f.mail_pagos,
    mailAutorizaciones: f.mail_autorizaciones,
    mailInternacion: f.mail_internacion,
    banco: f.banco,
    cbu: f.cbu,
    ultimoAumento: f.ultimo_aumento,
    contratoPensando: f.contrato_pensando,
    ambasFirmas: f.ambas_firmas,
    cartaAdhesion: f.carta_adhesion,
    normasBs: f.normas_bs,
    normasPs: f.normas_ps,
    observaciones: f.observaciones,
    publicaEnCartilla: f.publica_en_cartilla ?? true,
    editadoManualmente: Boolean(f.editado_manualmente),
    actualizadoEn: f.actualizado_en ?? null,
  };
}

function mapearAbm(f: FilaAbmDb): RegistroAbm {
  const cambiosCrudos = Array.isArray(f.cambios) ? f.cambios : [];
  const cambios: CambioAbm[] = cambiosCrudos
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => ({
      campo: String(c.campo ?? ""),
      antes: c.antes === null || c.antes === undefined ? null : String(c.antes),
      despues: c.despues === null || c.despues === undefined ? null : String(c.despues),
    }));

  return {
    id: f.id,
    prestadorId: f.prestador_id,
    tipo: f.tipo as TipoAbm,
    codigoPrestador: f.codigo_prestador,
    convenio: f.convenio,
    prestadorNombre: f.prestador_nombre,
    cuit: f.cuit,
    cambios,
    resumen: f.resumen,
    usuarioNombre: f.usuario_nombre,
    creadoEn: f.creado_en,
  };
}

/**
 * Lee el listado vigente de prestadores, la última importación y el historial
 * ABM. El filtro de acceso lo aplica RLS en Supabase (private.puede_ver_prestadores).
 */
export async function obtenerPrestadores(): Promise<{
  prestadores: Prestador[];
  ultimaImportacion: ImportacionPrestadores | null;
  registrosAbm: RegistroAbm[];
  errorLectura: boolean;
}> {
  const supabase = await createClient();

  const [resPrestadores, resImportacion, resAbm] = await Promise.all([
    supabase
      .from("prestadores")
      .select(
        "id, orden, origen, nombre, razon_social, cuit, cuit_digitos, bienestar_salud, pensando_salud, tiene_bienestar, tiene_pensando, planes_texto, red, zona, localidad, provincia, direccion, distrito, codigo_prestador, convenio, usuario_presmed, plazo_pago, telefonos, mails, mail_convenios, mail_facturacion, mail_pagos, mail_autorizaciones, mail_internacion, banco, cbu, ultimo_aumento, contrato_pensando, ambas_firmas, carta_adhesion, normas_bs, normas_ps, observaciones, publica_en_cartilla, editado_manualmente, actualizado_en",
      )
      .order("orden", { ascending: true })
      .range(0, 1999),
    supabase
      .from("prestadores_importaciones")
      .select("id, archivo_nombre, cantidad, importado_por_nombre, importado_en")
      .order("importado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("prestadores_abm")
      .select("id, prestador_id, tipo, codigo_prestador, convenio, prestador_nombre, cuit, cambios, resumen, usuario_nombre, creado_en")
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .range(0, 999),
  ]);

  if (resPrestadores.error) {
    console.error("No se pudieron leer los prestadores:", resPrestadores.error.code);
    return { prestadores: [], ultimaImportacion: null, registrosAbm: [], errorLectura: true };
  }

  const imp = resImportacion.data as FilaImportacionDb | null;
  const abm = resAbm.error ? [] : ((resAbm.data ?? []) as FilaAbmDb[]).map(mapearAbm);

  return {
    prestadores: ((resPrestadores.data ?? []) as FilaPrestadorDb[]).map(mapearPrestador),
    ultimaImportacion: imp
      ? {
          id: imp.id,
          archivoNombre: imp.archivo_nombre,
          cantidad: imp.cantidad,
          importadoPorNombre: imp.importado_por_nombre,
          importadoEn: imp.importado_en,
        }
      : null,
    registrosAbm: abm,
    errorLectura: false,
  };
}

// --- Cartilla médica y Farmacias ---

type FilaCartillaSedeDb = {
  id: number;
  orden: number;
  tipo: string;
  origen: string;
  prestador_id: number | null;
  razon_social: string;
  cuit: string | null;
  cuit_digitos: string | null;
  cuit_origen: string | null;
  direccion: string | null;
  zona: string | null;
  localidad: string | null;
  provincia: string | null;
  telefono1: string | null;
  telefono2: string | null;
  planes_bienestar: string | null;
  planes_pensando: string | null;
  tiene_bienestar: boolean;
  tiene_pensando: boolean;
  red: string | null;
  servicios: unknown;
  observaciones: string | null;
  editado_manualmente?: boolean;
  actualizado_en?: string | null;
};

type FilaImportacionCartillaDb = {
  id: number;
  archivo_nombre: string;
  cantidad_medica: number;
  cantidad_farmacias: number;
  cuits_archivo: number;
  cuits_individual: number;
  cuits_red: number;
  sin_cuit: number;
  importado_por_nombre: string;
  importado_en: string;
};

type FilaAbmCartillaDb = {
  id: number;
  sede_id: number | null;
  ambito: string;
  tipo: string;
  razon_social: string;
  cuit: string | null;
  localidad: string | null;
  red: string | null;
  cambios: unknown;
  resumen: string;
  usuario_nombre: string;
  creado_en: string;
};

function mapearServicios(raw: unknown): ServicioCartilla[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .map((s) => ({
      rubro: s.rubro === null || s.rubro === undefined ? null : String(s.rubro),
      tipoServicio: s.tipoServicio === null || s.tipoServicio === undefined ? null : String(s.tipoServicio),
      especialidad: s.especialidad === null || s.especialidad === undefined ? null : String(s.especialidad),
    }));
}

function mapearSedeCartilla(f: FilaCartillaSedeDb): SedeCartilla {
  return {
    id: f.id,
    orden: f.orden,
    tipo: f.tipo as TipoCartilla,
    origen: f.origen as OrigenCartilla,
    prestadorId: f.prestador_id,
    razonSocial: f.razon_social,
    cuit: f.cuit,
    cuitDigitos: f.cuit_digitos,
    cuitOrigen: (f.cuit_origen as CuitOrigen | null) ?? null,
    direccion: f.direccion,
    zona: f.zona,
    localidad: f.localidad,
    provincia: f.provincia,
    telefono1: f.telefono1,
    telefono2: f.telefono2,
    planesBienestar: f.planes_bienestar,
    planesPensando: f.planes_pensando,
    tieneBienestar: f.tiene_bienestar,
    tienePensando: f.tiene_pensando,
    red: f.red,
    servicios: mapearServicios(f.servicios),
    observaciones: f.observaciones,
    editadoManualmente: Boolean(f.editado_manualmente),
    actualizadoEn: f.actualizado_en ?? null,
  };
}

function mapearAbmCartilla(f: FilaAbmCartillaDb): RegistroAbmCartilla {
  const cambiosCrudos = Array.isArray(f.cambios) ? f.cambios : [];
  const cambios: CambioAbm[] = cambiosCrudos
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => ({
      campo: String(c.campo ?? ""),
      antes: c.antes === null || c.antes === undefined ? null : String(c.antes),
      despues: c.despues === null || c.despues === undefined ? null : String(c.despues),
    }));

  return {
    id: f.id,
    sedeId: f.sede_id,
    ambito: f.ambito as TipoCartilla,
    tipo: f.tipo as TipoAbm,
    razonSocial: f.razon_social,
    cuit: f.cuit,
    localidad: f.localidad,
    red: f.red,
    cambios,
    resumen: f.resumen,
    usuarioNombre: f.usuario_nombre,
    creadoEn: f.creado_en,
  };
}

/**
 * Lee todas las sedes de Cartilla médica y Farmacias (paginado en bloques de
 * 1000 para no chocarse con el límite default de PostgREST), la última
 * importación y el historial ABM. RLS: private.puede_ver_prestadores().
 */
export async function obtenerCartilla(): Promise<{
  sedesMedicas: SedeCartilla[];
  farmacias: SedeCartilla[];
  ultimaImportacionCartilla: ImportacionCartilla | null;
  registrosAbmCartilla: RegistroAbmCartilla[];
  errorLecturaCartilla: boolean;
}> {
  const supabase = await createClient();
  const TAM_BLOQUE = 1000;

  const leerTodasLasSedes = async () => {
    const acumuladas: FilaCartillaSedeDb[] = [];
    let desde = 0;
    while (desde < 10000) {
      const { data, error } = await supabase
        .from("cartilla_sedes")
        .select(
          "id, orden, tipo, origen, prestador_id, razon_social, cuit, cuit_digitos, cuit_origen, direccion, zona, localidad, provincia, telefono1, telefono2, planes_bienestar, planes_pensando, tiene_bienestar, tiene_pensando, red, servicios, observaciones, editado_manualmente, actualizado_en",
        )
        .order("tipo", { ascending: true })
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(desde, desde + TAM_BLOQUE - 1);

      if (error) return { data: null as FilaCartillaSedeDb[] | null, error };
      const lote = (data ?? []) as FilaCartillaSedeDb[];
      acumuladas.push(...lote);
      if (lote.length < TAM_BLOQUE) break;
      desde += TAM_BLOQUE;
    }
    return { data: acumuladas, error: null };
  };

  const [resSedes, resImportacion, resAbm] = await Promise.all([
    leerTodasLasSedes(),
    supabase
      .from("cartilla_importaciones")
      .select(
        "id, archivo_nombre, cantidad_medica, cantidad_farmacias, cuits_archivo, cuits_individual, cuits_red, sin_cuit, importado_por_nombre, importado_en",
      )
      .order("importado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("cartilla_abm")
      .select("id, sede_id, ambito, tipo, razon_social, cuit, localidad, red, cambios, resumen, usuario_nombre, creado_en")
      .order("creado_en", { ascending: false })
      .order("id", { ascending: false })
      .range(0, 999),
  ]);

  if (resSedes.error || !resSedes.data) {
    console.error("No se pudo leer la cartilla:", resSedes.error?.code);
    return {
      sedesMedicas: [],
      farmacias: [],
      ultimaImportacionCartilla: null,
      registrosAbmCartilla: [],
      errorLecturaCartilla: true,
    };
  }

  const mapeadas = resSedes.data.map(mapearSedeCartilla);
  const imp = resImportacion.data as FilaImportacionCartillaDb | null;
  const abm = resAbm.error ? [] : ((resAbm.data ?? []) as FilaAbmCartillaDb[]).map(mapearAbmCartilla);

  return {
    sedesMedicas: mapeadas.filter((s) => s.tipo === "medica"),
    farmacias: mapeadas.filter((s) => s.tipo === "farmacia"),
    ultimaImportacionCartilla: imp
      ? {
          id: imp.id,
          archivoNombre: imp.archivo_nombre,
          cantidadMedica: imp.cantidad_medica,
          cantidadFarmacias: imp.cantidad_farmacias,
          cuitsArchivo: imp.cuits_archivo,
          cuitsIndividual: imp.cuits_individual,
          cuitsRed: imp.cuits_red,
          sinCuit: imp.sin_cuit,
          importadoPorNombre: imp.importado_por_nombre,
          importadoEn: imp.importado_en,
        }
      : null,
    registrosAbmCartilla: abm,
    errorLecturaCartilla: false,
  };
}
