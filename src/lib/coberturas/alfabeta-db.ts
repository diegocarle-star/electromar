import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { CorridaAlfaBeta, ProductoAlfaBeta, ResumenAlfaBeta } from "./alfabeta-tipos";

export {
  drogaPreferidaAlfaBeta,
  sugerirEnvaseDesdeAlfaBeta,
  type CorridaAlfaBeta,
  type ProductoAlfaBeta,
  type ResumenAlfaBeta,
  type SugerenciaEnvaseAlfaBeta,
} from "./alfabeta-tipos";

const numONulo = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};

function mapearCorrida(r: unknown): CorridaAlfaBeta | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const id = numONulo(o.id);
  if (!id) return null;
  return {
    id,
    origen: (o.origen as CorridaAlfaBeta["origen"]) ?? "cron",
    estado: (o.estado as CorridaAlfaBeta["estado"]) ?? "ok",
    edicionManual: numONulo(o.edicion_manual),
    alfabetaId: numONulo(o.alfabeta_id),
    tipoCatalogo: (o.tipo_catalogo as CorridaAlfaBeta["tipoCatalogo"]) ?? null,
    nombreArchivo: typeof o.nombre_archivo === "string" ? o.nombre_archivo : null,
    productosProcesados: numONulo(o.productos_procesados) ?? 0,
    monodrogasProcesadas: numONulo(o.monodrogas_procesadas) ?? 0,
    drogasPrecioActualizado: numONulo(o.drogas_precio_actualizado) ?? 0,
    iniciadoEn: typeof o.iniciado_en === "string" ? o.iniciado_en : "",
    finalizadoEn: typeof o.finalizado_en === "string" ? o.finalizado_en : null,
    errorCodigo: typeof o.error_codigo === "string" ? o.error_codigo : null,
  };
}

export function mapearProductoAlfaBeta(r: Record<string, unknown>): ProductoAlfaBeta {
  return {
    nroRegistro: numONulo(r.nro_registro) ?? 0,
    troquel: typeof r.troquel === "string" ? r.troquel : null,
    codBarra: typeof r.cod_barra === "string" ? r.cod_barra : null,
    nombreComercial: typeof r.nombre_comercial === "string" ? r.nombre_comercial : "",
    presentacion: typeof r.presentacion === "string" ? r.presentacion : null,
    laboratorio: typeof r.laboratorio === "string" ? r.laboratorio : null,
    monodrogaTexto: typeof r.monodroga_texto === "string" ? r.monodroga_texto : null,
    drogasTexto: typeof r.drogas_texto === "string" ? r.drogas_texto : null,
    potencia: typeof r.potencia === "string" ? r.potencia : null,
    unidadPotencia: typeof r.unidad_potencia === "string" ? r.unidad_potencia : null,
    forma: typeof r.forma === "string" ? r.forma : null,
    via: typeof r.via === "string" ? r.via : null,
    unidades: numONulo(r.unidades),
    precioSugerido: numONulo(r.precio_sugerido),
    fechaVigencia: typeof r.fecha_vigencia === "string" ? r.fecha_vigencia : null,
    heladera: r.heladera === true,
    activo: r.activo !== false,
  };
}

export const getResumenAlfaBeta = cache(async (): Promise<ResumenAlfaBeta | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_alfabeta_resumen");
  if (error || !data || typeof data !== "object") {
    if (error) console.error("cob_alfabeta_resumen falló:", error.code ?? "sin código");
    return null;
  }
  const o = data as Record<string, unknown>;
  const historialCrudo = Array.isArray(o.historial) ? o.historial : [];
  return {
    totalProductos: numONulo(o.total_productos) ?? 0,
    productosActivos: numONulo(o.productos_activos) ?? 0,
    totalMonodrogas: numONulo(o.total_monodrogas) ?? 0,
    totalPrincipios: numONulo(o.total_principios) ?? 0,
    vinculadasSur: numONulo(o.vinculadas_sur) ?? 0,
    ultimaEdicionMensual: numONulo(o.ultima_edicion_mensual),
    ultimaSync: mapearCorrida(o.ultima_sync),
    historial: historialCrudo.map(mapearCorrida).filter((x): x is CorridaAlfaBeta => x !== null),
  };
});
