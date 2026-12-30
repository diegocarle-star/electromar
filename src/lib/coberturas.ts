import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { puedeGestionarCoberturas, type Usuario } from "@/lib/auth";
import { hoyAR } from "@/lib/novedades/fechas";
import { getAfiliadosConPendiente } from "@/lib/coberturas/formularios-lectura";
import { normalizarEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { armarFilaPadron, contarAtencion, ordenarFormularios, type FilaPadron } from "@/lib/coberturas/padron";
import type { Circuito, Condicion, Programa, RecuperoSur } from "@/lib/coberturas/textos";

// Lecturas de Coberturas especiales (datos de salud), siempre con la sesión de
// quien mira: RLS deja pasar solo a quien tiene el permiso. Se pide cada
// columna por nombre. Nunca se loguean nombres, DNI ni diagnósticos: solo
// códigos de error. El nombre real de un afiliado confidencial se lee SOLO en
// la ficha (getFicha); las listas se arman con el código (armarFilaPadron).

const TAMANO_PAGINA = 1000; // el tope de filas por pedido de la API (config.toml: max_rows)
const MAXIMO_PAGINAS = 50;

type Pagina = PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>;

// La API corta en 1000 filas sin avisar: se pide por páginas (ordenadas por id)
// hasta que una venga incompleta, así los contadores nunca quedan truncos.
async function traerTodo<T>(consulta: string, pedir: (desde: number, hasta: number) => Pagina): Promise<T[]> {
  const todas: T[] = [];
  for (let pagina = 0; pagina < MAXIMO_PAGINAS; pagina++) {
    const desde = pagina * TAMANO_PAGINA;
    const { data, error } = await pedir(desde, desde + TAMANO_PAGINA - 1);
    if (error) throw new Error(`${consulta}: ${error.code ?? "sin_codigo"}`);
    const filas = (data ?? []) as T[];
    todas.push(...filas);
    if (filas.length < TAMANO_PAGINA) return todas;
  }
  throw new Error(`${consulta}: demasiadas_filas`);
}

function sinError<T>(consulta: string, r: { data: T | null; error: { code?: string } | null }): T | null {
  if (r.error) throw new Error(`${consulta}: ${r.error.code ?? "sin_codigo"}`);
  return r.data;
}

// --- catálogos ---
export type Catalogo = { id: number; nombre: string; activo: boolean };
export type Droga = {
  id: number;
  nombre: string;
  presentacion: string | null;
  recuperoSur: RecuperoSur;
  permiteAlternativo: boolean;
  precioGuia: number | null;
  precioMisValidaciones: number | null;
  activo: boolean;
  alfabetaRegistro?: number | null;
};

export type Catalogos = { droguerias: Catalogo[]; drogas: Droga[] };

type FilaDroga = {
  id: number;
  nombre: string;
  presentacion: string | null;
  recupero_sur: RecuperoSur;
  permite_alternativo: boolean;
  precio_guia: number | null;
  precio_mis_validaciones: number | null;
  activo: boolean;
  alfabeta_registro: number | null;
};

export const getCatalogos = cache(async (): Promise<Catalogos> => {
  const supabase = await createClient();
  const [droguerias, drogas] = await Promise.all([
    supabase.from("cob_droguerias").select("id, nombre, activo").order("nombre").limit(TAMANO_PAGINA),
    traerTodo<FilaDroga>("cob_drogas", (d, h) =>
      supabase
        .from("cob_drogas")
        .select("id, nombre, presentacion, recupero_sur, permite_alternativo, precio_guia, precio_mis_validaciones, activo, alfabeta_registro")
        .order("id")
        .range(d, h),
    ),
  ]);
  return {
    droguerias: (sinError("cob_droguerias", droguerias) ?? []) as Catalogo[],
    drogas: drogas
      .map((d) => ({
        id: d.id,
        nombre: d.nombre,
        presentacion: d.presentacion,
        recuperoSur: d.recupero_sur,
        permiteAlternativo: d.permite_alternativo,
        precioGuia: d.precio_guia,
        precioMisValidaciones: d.precio_mis_validaciones,
        activo: d.activo,
        alfabetaRegistro: d.alfabeta_registro ?? null,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || (a.presentacion ?? "").localeCompare(b.presentacion ?? "", "es")),
  };
});

// --- padrón ---
export type Padron = { filas: FilaPadron[]; hoy: string };

type FilaAfiliado = {
  id: number;
  dni: string;
  apellido_nombre: string;
  es_confidencial: boolean;
  codigo_confidencial: string | null;
  ente: string | null;
  entidad: string | null;
  circuito: Circuito;
  activo: boolean;
  formulario_sin_fecha: boolean;
};

// Todo el padrón ya resuelto para las listas (una fila por afiliado). Con
// `cache`, el menú, el inicio y la página comparten una sola lectura por pedido.
export const getPadron = cache(async (): Promise<Padron> => {
  const supabase = await createClient();
  const hoy = hoyAR();
  const [afiliados, programas, vigentes, conPendiente] = await Promise.all([
    traerTodo<FilaAfiliado>("cob_afiliados", (d, h) =>
      supabase
        .from("cob_afiliados")
        .select("id, dni, apellido_nombre, es_confidencial, codigo_confidencial, ente, entidad, circuito, activo, formulario_sin_fecha")
        .order("id")
        .range(d, h),
    ),
    traerTodo<{ id: number; afiliado_id: number; programa: Programa }>("cob_afiliado_programas", (d, h) =>
      supabase.from("cob_afiliado_programas").select("id, afiliado_id, programa").order("id").range(d, h),
    ),
    traerTodo<{ afiliado_id: number; fecha: string }>("cob_formulario_vigente", (d, h) =>
      supabase.from("cob_formulario_vigente").select("afiliado_id, fecha").order("afiliado_id").range(d, h),
    ),
    getAfiliadosConPendiente(),
  ]);

  const programasDe = new Map<number, Programa[]>();
  for (const p of programas) programasDe.set(p.afiliado_id, [...(programasDe.get(p.afiliado_id) ?? []), p.programa]);
  const fechaDe = new Map(vigentes.map((v) => [v.afiliado_id, v.fecha]));
  const esperanAlMedico = new Set(conPendiente);

  const filas = afiliados.map((a) =>
    armarFilaPadron(
      {
        id: a.id,
        dni: a.dni,
        apellidoNombre: a.apellido_nombre,
        esConfidencial: a.es_confidencial,
        codigoConfidencial: a.codigo_confidencial,
        ...normalizarEnteEntidad(a.ente, a.entidad),
        circuito: a.circuito,
        activo: a.activo,
        formularioSinFecha: a.formulario_sin_fecha,
      },
      {
        programas: programasDe.get(a.id) ?? [],
        fechaFormulario: fechaDe.get(a.id) ?? null,
        pendiente: esperanAlMedico.has(a.id),
      },
      hoy,
    ),
  );
  filas.sort((x, y) => x.nombre.localeCompare(y.nombre, "es") || (x.dni ?? "").localeCompare(y.dni ?? "") || x.id - y.id);
  return { filas, hoy };
});

// Cuántos formularios están vencidos o por vencer (el número del menú y la
// franja del inicio). Solo se consulta si la persona tiene el permiso; si algo
// falla, 0 (el aviso es un extra, nunca debe romper otra pantalla).
export const contarVencimientosCoberturas = cache(async (usuario: Usuario): Promise<number> => {
  if (!(await puedeGestionarCoberturas(usuario))) return 0;
  try {
    return contarAtencion((await getPadron()).filas);
  } catch (e) {
    console.error("contarVencimientosCoberturas:", e instanceof Error ? e.message : "error");
    return 0;
  }
});

// --- ficha ---
export type FormularioCargado = { id: number; fecha: string; cargadoPorNombre: string | null; cargadoEn: string };
export type LineaMedicacion = {
  id: number;
  drogaId: number | null;
  droga: string | null;
  descripcion: string;
  cantidadMensual: number | null;
  origen: "area" | "formulario"; // formulario: la autorizó el médico (no se edita ni se quita)
  solicitudMedicamentoId: number | null;
};
export type Ficha = {
  id: number;
  dni: string;
  cuil: string | null;
  cuilTitular: string | null;
  apellidoNombre: string; // el real: solo la ficha lo muestra
  esConfidencial: boolean;
  codigoConfidencial: string | null;
  condicion: Condicion | null;
  ente: string | null;
  entidad: string | null;
  plan: string | null;
  provincia: string | null;
  localidad: string | null;
  circuito: Circuito;
  lugarRetiro: string | null;
  activo: boolean;
  notas: string | null;
  formularioSinFecha: boolean;
  programas: { programa: Programa; diagnostico: string | null; porcentaje: number | null }[];
  formularios: FormularioCargado[]; // del más reciente al más viejo; el primero es el vigente
  medicacion: LineaMedicacion[];
};

const COLUMNAS_FICHA =
  "id, dni, cuil, cuil_titular, apellido_nombre, es_confidencial, codigo_confidencial, condicion, ente, entidad, plan, provincia, localidad, circuito, lugar_retiro, activo, notas, formulario_sin_fecha";

export async function getFicha(id: number): Promise<Ficha | null> {
  const supabase = await createClient();
  const [afiliado, programas, formularios, medicacion, catalogos] = await Promise.all([
    supabase.from("cob_afiliados").select(COLUMNAS_FICHA).eq("id", id).maybeSingle(),
    supabase.from("cob_afiliado_programas").select("programa, diagnostico, porcentaje").eq("afiliado_id", id).order("id"),
    supabase
      .from("cob_formularios_cronicidad")
      .select("id, fecha, cargado_por_nombre, cargado_en")
      .eq("afiliado_id", id)
      .order("fecha", { ascending: false })
      .order("id", { ascending: false })
      .limit(TAMANO_PAGINA),
    supabase
      .from("cob_medicacion_habitual")
      .select("id, droga_id, descripcion, cantidad_mensual, origen, solicitud_medicamento_id")
      .eq("afiliado_id", id)
      .order("id")
      .limit(TAMANO_PAGINA),
    getCatalogos(),
  ]);
  const a = sinError("cob_afiliados", afiliado) as Record<string, unknown> | null;
  if (!a) return null;
  const drogaDe = new Map(catalogos.drogas.map((d) => [d.id, d.presentacion ? `${d.nombre} (${d.presentacion})` : d.nombre]));
  return {
    id: a.id as number,
    dni: a.dni as string,
    cuil: a.cuil as string | null,
    cuilTitular: a.cuil_titular as string | null,
    apellidoNombre: a.apellido_nombre as string,
    esConfidencial: a.es_confidencial as boolean,
    codigoConfidencial: a.codigo_confidencial as string | null,
    condicion: a.condicion as Condicion | null,
    ...normalizarEnteEntidad(a.ente, a.entidad),
    plan: a.plan as string | null,
    provincia: a.provincia as string | null,
    localidad: a.localidad as string | null,
    circuito: a.circuito as Circuito,
    lugarRetiro: a.lugar_retiro as string | null,
    activo: a.activo as boolean,
    notas: a.notas as string | null,
    formularioSinFecha: a.formulario_sin_fecha as boolean,
    programas: ((sinError("cob_afiliado_programas", programas) ?? []) as Record<string, unknown>[]).map((p) => ({
      programa: p.programa as Programa,
      diagnostico: p.diagnostico as string | null,
      porcentaje: p.porcentaje as number | null,
    })),
    formularios: ordenarFormularios(
      ((sinError("cob_formularios_cronicidad", formularios) ?? []) as Record<string, unknown>[]).map((f) => ({
        id: f.id as number,
        fecha: f.fecha as string,
        cargadoPorNombre: f.cargado_por_nombre as string | null,
        cargadoEn: f.cargado_en as string,
      })),
    ),
    medicacion: ((sinError("cob_medicacion_habitual", medicacion) ?? []) as Record<string, unknown>[]).map((m) => ({
      id: m.id as number,
      drogaId: m.droga_id as number | null,
      droga: m.droga_id === null ? null : (drogaDe.get(m.droga_id as number) ?? null),
      descripcion: m.descripcion as string,
      cantidadMensual: m.cantidad_mensual as number | null,
      origen: m.origen as "area" | "formulario",
      solicitudMedicamentoId: m.solicitud_medicamento_id as number | null,
    })),
  };
}
