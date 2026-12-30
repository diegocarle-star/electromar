import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  ConvenioResumen,
  ExcluidoItem,
  LoteArancelesResumen,
  PendienteBp,
  RegionArancel,
  SinArancelItem,
  TipoOrigenArancel,
  VigenciaResumen,
} from "@/lib/aranceles/tipos";

type FilaLoteDb = {
  id: number;
  archivo_nombre: string;
  fecha_corte: string;
  resumen: Record<string, unknown> | null;
  pendientes: unknown;
  sin_aranceles: unknown;
  excluidos: unknown;
  importado_por_nombre: string;
  importado_en: string;
};

type FilaConvenioDb = {
  id: number;
  nombre: string;
  region: string;
  origen_drive_carpeta: string | null;
  alertas: unknown;
  notas: string | null;
};

type FilaVigenciaDb = {
  id: number;
  convenio_id: number;
  periodo: string;
  tipo_origen: string;
  archivo_origen: string;
  es_arrastre_previo_sep: boolean;
  revision_manual: boolean;
  notas: string | null;
  cantidad_items: number;
  cantidad_sin_codigo: number;
};

export async function obtenerEstadoAranceles(): Promise<{
  ultimoLote: LoteArancelesResumen | null;
  convenios: ConvenioResumen[];
  errorLectura: boolean;
}> {
  const supabase = await createClient();

  const [resLote, resConvs, resVigs] = await Promise.all([
    supabase
      .from("arancel_lotes")
      .select("id, archivo_nombre, fecha_corte, resumen, pendientes, sin_aranceles, excluidos, importado_por_nombre, importado_en")
      .order("importado_en", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("arancel_convenios")
      .select("id, nombre, region, origen_drive_carpeta, alertas, notas")
      .eq("activo", true)
      .order("nombre", { ascending: true }),
    supabase
      .from("arancel_vigencias")
      .select("id, convenio_id, periodo, tipo_origen, archivo_origen, es_arrastre_previo_sep, revision_manual, notas, cantidad_items, cantidad_sin_codigo")
      .order("periodo", { ascending: false }),
  ]);

  if (resLote.error || resConvs.error || resVigs.error) {
    return { ultimoLote: null, convenios: [], errorLectura: true };
  }

  const loteRow = resLote.data as FilaLoteDb | null;
  const ultimoLote: LoteArancelesResumen | null = loteRow
    ? {
        id: Number(loteRow.id),
        archivoNombre: loteRow.archivo_nombre,
        fechaCorte: String(loteRow.fecha_corte),
        resumen: (loteRow.resumen ?? {}) as Record<string, unknown>,
        pendientes: Array.isArray(loteRow.pendientes) ? (loteRow.pendientes as PendienteBp[]) : [],
        sinAranceles: Array.isArray(loteRow.sin_aranceles) ? (loteRow.sin_aranceles as SinArancelItem[]) : [],
        excluidos: Array.isArray(loteRow.excluidos) ? (loteRow.excluidos as ExcluidoItem[]) : [],
        importadoPorNombre: loteRow.importado_por_nombre,
        importadoEn: loteRow.importado_en,
      }
    : null;

  const vigsPorConv = new Map<number, VigenciaResumen[]>();
  for (const raw of (resVigs.data ?? []) as FilaVigenciaDb[]) {
    const cid = Number(raw.convenio_id);
    const list = vigsPorConv.get(cid) ?? [];
    list.push({
      id: Number(raw.id),
      periodo: String(raw.periodo).slice(0, 7),
      tipoOrigen: raw.tipo_origen as TipoOrigenArancel,
      archivoOrigen: raw.archivo_origen,
      esArrastrePrevioSep: Boolean(raw.es_arrastre_previo_sep),
      revisionManual: Boolean(raw.revision_manual),
      notas: raw.notas,
      cantidadItems: Number(raw.cantidad_items ?? 0),
      cantidadSinCodigo: Number(raw.cantidad_sin_codigo ?? 0),
    });
    vigsPorConv.set(cid, list);
  }

  const convenios: ConvenioResumen[] = ((resConvs.data ?? []) as FilaConvenioDb[]).map((c) => {
    const id = Number(c.id);
    return {
      id,
      nombre: c.nombre,
      region: c.region as RegionArancel,
      origenDriveCarpeta: c.origen_drive_carpeta,
      alertas: Array.isArray(c.alertas) ? (c.alertas as string[]) : [],
      notas: c.notas,
      vigencias: vigsPorConv.get(id) ?? [],
    };
  });

  return { ultimoLote, convenios, errorLectura: false };
}
