"use server";

import { refresh } from "next/cache";
import { exigirCoberturas } from "@/lib/auth";
import {
  armarLotesProductos,
  armarPaqueteAlfaBeta,
  esFirmaZip,
  extraerArchivosZip,
  TAMANO_LOTE_PRODUCTOS,
  TAMANO_MAX_ZIP_BYTES,
} from "@/lib/coberturas/alfabeta";
import { mapearProductoAlfaBeta, type ProductoAlfaBeta } from "@/lib/coberturas/alfabeta-db";
import { createClient } from "@/lib/supabase/server";

export type ResultadoBusquedaAlfaBeta =
  | { ok: true; productos: ProductoAlfaBeta[] }
  | { ok: false; error: string };

export type ResultadoSyncAlfaBeta =
  | { ok: true; mensaje: string }
  | { ok: false; error: string };

export async function buscarAlfaBetaAccion(
  consulta: string,
  soloActivos = true,
  limite = 20,
): Promise<ResultadoBusquedaAlfaBeta> {
  await exigirCoberturas();
  const q = typeof consulta === "string" ? consulta.trim() : "";
  if (q.length < 2) return { ok: true, productos: [] };

  const lim = Math.min(Math.max(Number.isFinite(limite) ? Math.floor(limite) : 20, 1), 50);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_alfabeta_buscar", {
    p_consulta: q.slice(0, 120),
    p_solo_activos: soloActivos !== false,
    p_limite: lim,
  });
  if (error) {
    console.error("cob_alfabeta_buscar falló:", error.code ?? "sin código");
    return { ok: false, error: "No pudimos buscar en Alfa Beta." };
  }
  const filas = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  return { ok: true, productos: filas.map(mapearProductoAlfaBeta) };
}

export async function sincronizarAlfaBetaAhora(forzarMensual = false): Promise<ResultadoSyncAlfaBeta> {
  await exigirCoberturas();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  if (!supabaseUrl) {
    return { ok: false, error: "Falta configurar NEXT_PUBLIC_SUPABASE_URL." };
  }

  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getSession();
  const accessToken = sesion.session?.access_token;
  if (!accessToken) {
    return { ok: false, error: "Sesión vencida. Volvé a iniciar sesión." };
  }

  try {
    const resp = await fetch(`${supabaseUrl}/functions/v1/sincronizar-vademecum`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ forzarMensual: forzarMensual === true }),
      cache: "no-store",
      signal: AbortSignal.timeout(120_000),
    });

    const payload = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok || !payload || payload.ok !== true) {
      const cod = typeof payload?.error === "string" ? payload.error : "error_sync";
      if (cod === "sin_credenciales_alfabeta") {
        return { ok: false, error: "La función sincronizar-vademecum todavía no tiene cargadas las credenciales de Alfa Beta." };
      }
      if (cod === "alfabeta_login_fallo") {
        return { ok: false, error: "Alfa Beta rechazó el inicio de sesión. Revisá usuario y clave en los secretos." };
      }
      if (resp.status === 404) {
        return { ok: false, error: "La función sincronizar-vademecum no está desplegada en este entorno. Podés subir un .zip manual abajo." };
      }
      return { ok: false, error: `No se pudo sincronizar (${cod}).` };
    }

    refresh();
    const notaMensual =
      payload.requiere_carga_mensual === true
        ? " Nota: falta la carga mensual completa de esta edición (~54.000 presentaciones); correla desde el workflow mensual o usando \"Importar .zip manual\"."
        : "";
    if (payload.estado === "sin_cambios") {
      return {
        ok: true,
        mensaje: `Sin cambios: ya tenés la última actualización diaria de la edición Nº ${String(payload.edicion ?? "")}.${notaMensual}`,
      };
    }
    const prods = typeof payload.productos_procesados === "number" ? payload.productos_procesados.toLocaleString("es-AR") : "0";
    const precios = typeof payload.drogas_precio_actualizado === "number" ? payload.drogas_precio_actualizado : 0;
    return {
      ok: true,
      mensaje: `Actualización diaria aplicada: ${prods} presentaciones procesadas${precios > 0 ? ` y ${precios} precios guía actualizados` : ""}.${notaMensual}`,
    };
  } catch (e) {
    console.error("sincronizarAlfaBetaAhora falló:", e instanceof Error ? e.name : "error");
    return { ok: false, error: "No pudimos conectarnos con la función de sincronización. Podés subir un .zip manual." };
  }
}

export async function importarZipAlfaBetaManual(formData: FormData): Promise<ResultadoSyncAlfaBeta> {
  await exigirCoberturas();
  if (!(formData instanceof FormData)) return { ok: false, error: "Archivo inválido." };

  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size <= 0) {
    return { ok: false, error: "Elegí un archivo .zip de Alfa Beta." };
  }
  if (archivo.size > TAMANO_MAX_ZIP_BYTES) {
    return { ok: false, error: "El archivo supera el límite de 25 MB." };
  }

  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (!esFirmaZip(bytes)) {
    return { ok: false, error: "El archivo no es un .zip válido." };
  }

  const supabase = await createClient();
  let syncId: number | null = null;
  let totalProductos = 0;
  let totalMonodrogas = 0;
  let totalPrecios = 0;

  try {
    const extraidos = await extraerArchivosZip(bytes);
    const paquete = armarPaqueteAlfaBeta(extraidos);
    const tipoArchivo: "mensual" | "diario" = paquete.productos.length > 10_000 ? "mensual" : "diario";

    const { data: idCreado, error: errInit } = await supabase.rpc("cob_alfabeta_manual_iniciar", {
      p_tipo: tipoArchivo,
      p_archivo: archivo.name.slice(0, 120),
    });
    if (errInit || typeof idCreado !== "number") {
      return { ok: false, error: "No pudimos iniciar la importación en la base." };
    }
    syncId = idCreado;

    const { data: monoCount, error: errMaestros } = await supabase.rpc("cob_alfabeta_manual_maestros", {
      p_datos: paquete.maestros,
    });
    if (errMaestros) throw new Error("error_maestros");
    if (typeof monoCount === "number") totalMonodrogas = monoCount;

    const lotes = armarLotesProductos(paquete.productos, TAMANO_LOTE_PRODUCTOS);
    for (const lote of lotes) {
      const { data: resLote, error: errLote } = await supabase.rpc("cob_alfabeta_manual_lote", {
        p_lote: lote,
      });
      if (errLote) throw new Error("error_lote");
      if (resLote && typeof resLote === "object") {
        const r = resLote as Record<string, unknown>;
        if (typeof r.productos === "number") totalProductos += r.productos;
        if (typeof r.precios_actualizados === "number") totalPrecios += r.precios_actualizados;
      }
    }

    await supabase.rpc("cob_alfabeta_manual_cerrar", {
      p_sync_id: syncId,
      p_estado: "ok",
      p_productos: totalProductos,
      p_monodrogas: totalMonodrogas,
      p_precios: totalPrecios,
      p_error: null,
    });

    refresh();
    return {
      ok: true,
      mensaje: `Archivo importado (${tipoArchivo}): ${totalProductos.toLocaleString("es-AR")} presentaciones procesadas${totalPrecios > 0 ? ` y ${totalPrecios} precios guía actualizados` : ""}.`,
    };
  } catch (e) {
    const cod = e instanceof Error && /^[a-z0-9_]{3,60}$/.test(e.message) ? e.message : "error_importacion";
    if (syncId !== null) {
      await supabase.rpc("cob_alfabeta_manual_cerrar", {
        p_sync_id: syncId,
        p_estado: "error",
        p_productos: totalProductos,
        p_monodrogas: totalMonodrogas,
        p_precios: totalPrecios,
        p_error: cod,
      });
    }
    if (cod === "falta_manual_dat") {
      return { ok: false, error: "El .zip no contiene manual_nuevaversion.dat ni manual.dat." };
    }
    return { ok: false, error: `No se pudo importar el archivo (${cod}).` };
  }
}
