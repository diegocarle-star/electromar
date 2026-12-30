"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin, exigirUsuarioHabilitado } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TEXTOS } from "@/lib/aranceles/textos";
import type {
  ConvenioImportacionJson,
  ExcluidoItem,
  PendienteBp,
  ResultadoBusquedaAranceles,
  SinArancelItem,
} from "@/lib/aranceles/tipos";

export type ParamsBuscarAranceles = {
  convenioId?: number | null;
  region?: string | null;
  periodo?: string | null; // "YYYY-MM-01" o "" / null
  texto?: string | null;
  soloSinCodigo?: boolean;
  pagina?: number;
  porPagina?: number;
};

type ResultadoBuscar =
  | { ok: true; data: ResultadoBusquedaAranceles }
  | { ok: false; error: string };

type ResultadoLote =
  | { ok: true; loteId: number }
  | { ok: false; error: string };

type ResultadoConvenio =
  | { ok: true; convenioId: number; vigencias: number; items: number }
  | { ok: false; error: string };

function mensajeError(raw: string): string {
  for (const [codigo, texto] of Object.entries(TEXTOS.erroresRpc)) {
    if (codigo !== "generico" && raw.includes(codigo)) return texto;
  }
  return TEXTOS.erroresRpc.generico;
}

export async function buscarArancelesAction(
  params: ParamsBuscarAranceles
): Promise<ResultadoBuscar> {
  await exigirUsuarioHabilitado();
  const supabase = await createClient();

  const periodoLimpio =
    params.periodo && /^\d{4}-\d{2}-\d{2}$/.test(params.periodo)
      ? params.periodo
      : params.periodo && /^\d{4}-\d{2}$/.test(params.periodo)
      ? `${params.periodo}-01`
      : null;

  const regionLimpia =
    params.region && ["AMBA", "CORDOBA", "MENDOZA"].includes(params.region.toUpperCase())
      ? params.region.toUpperCase()
      : null;

  const { data, error } = await supabase.rpc("aranceles_buscar", {
    p_convenio_id: params.convenioId ? Number(params.convenioId) : null,
    p_region: regionLimpia,
    p_periodo: periodoLimpio,
    p_texto: params.texto ? String(params.texto).slice(0, 120) : null,
    p_solo_sin_codigo: Boolean(params.soloSinCodigo),
    p_pagina: Math.max(1, Number(params.pagina ?? 1)),
    p_por_pagina: Math.min(100, Math.max(1, Number(params.porPagina ?? 50))),
  });

  if (error) {
    return { ok: false, error: mensajeError(error.message) };
  }

  return { ok: true, data: data as ResultadoBusquedaAranceles };
}

export async function iniciarLoteArancelesAction(entrada: {
  archivoNombre: string;
  fechaCorte: string;
  resumen: Record<string, unknown>;
  pendientes: PendienteBp[];
  sinAranceles: SinArancelItem[];
  excluidos: ExcluidoItem[];
}): Promise<ResultadoLote> {
  await exigirAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("aranceles_iniciar_lote", {
    p_archivo: String(entrada.archivoNombre || "aranceles.json").slice(0, 200),
    p_fecha_corte: entrada.fechaCorte,
    p_resumen: entrada.resumen ?? {},
    p_pendientes: entrada.pendientes ?? [],
    p_sin_aranceles: entrada.sinAranceles ?? [],
    p_excluidos: entrada.excluidos ?? [],
  });

  if (error) {
    return { ok: false, error: mensajeError(error.message) };
  }

  return { ok: true, loteId: Number(data) };
}

export async function importarConvenioArancelesAction(
  loteId: number,
  convenio: ConvenioImportacionJson
): Promise<ResultadoConvenio> {
  await exigirAdmin();
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("aranceles_importar_convenio", {
    p_lote_id: Number(loteId),
    p_convenio: convenio,
  });

  if (error) {
    return { ok: false, error: mensajeError(error.message) };
  }

  const res = (data ?? {}) as {
    convenio_id?: number;
    vigencias?: number;
    items?: number;
  };
  return {
    ok: true,
    convenioId: Number(res.convenio_id ?? 0),
    vigencias: Number(res.vigencias ?? 0),
    items: Number(res.items ?? 0),
  };
}

export async function anexarItemsArancelesAction(entrada: {
  convenioId: number;
  periodo: string;
  tipoOrigen: string;
  items: ConvenioImportacionJson["vigencias"][number]["items"];
}): Promise<{ ok: true; agregados: number } | { ok: false; error: string }> {
  await exigirAdmin();
  const supabase = await createClient();

  const periodoLimpio = /^\d{4}-\d{2}$/.test(entrada.periodo)
    ? `${entrada.periodo}-01`
    : entrada.periodo;

  const { data, error } = await supabase.rpc("aranceles_anexar_items", {
    p_convenio_id: Number(entrada.convenioId),
    p_periodo: periodoLimpio,
    p_tipo_origen: entrada.tipoOrigen,
    p_items: entrada.items,
  });

  if (error) {
    return { ok: false, error: mensajeError(error.message) };
  }
  return { ok: true, agregados: Number(data ?? 0) };
}

export async function finalizarImportacionArancelesAction(): Promise<{ ok: true }> {
  await exigirAdmin();
  revalidatePath("/herramientas/aranceles");
  return { ok: true };
}
