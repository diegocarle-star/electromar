"use server";

import { exigirCoberturas } from "@/lib/auth";
import { getCatalogos } from "@/lib/coberturas";
import { aCatalogoDrogaIa, getContextoIaReceta } from "@/lib/coberturas-pedidos";
import {
  BUCKET_COBERTURAS,
  BYTES_FIRMA,
  esIdAdjunto,
  esMimeAdjunto,
  TAMANO_MAXIMO,
  tipoPorFirma,
  validarAdjunto,
} from "@/lib/coberturas/adjuntos";
import { estaIaConfigurada, getLectorDocumentos } from "@/lib/coberturas/ia/gemini";
import { ERRORES_IA } from "@/lib/coberturas/ia/textos";
import {
  MAX_ARCHIVOS_IA,
  type ArchivoParaIa,
  type ResultadoCotizacionIa,
  type ResultadoRecetaIa,
  type ResultadoSugerenciaSurIa,
} from "@/lib/coberturas/ia/tipos";
import { createClient } from "@/lib/supabase/server";

// Asistencia con IA para Coberturas especiales (Etapa 3, Tarea 3.3).
//   - Arranca siempre con exigirCoberturas().
//   - Nunca guarda en la base ni expone GEMINI_API_KEY ni loguea documentos/datos de salud.
//   - Siempre devuelve datos para revisión y confirmación humana en pantalla.

export type ResultadoAccionIa<T> = { ok: true; datos: T } | { ok: false; error: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

async function leerArchivoFile(
  entrada: File,
): Promise<{ ok: true; archivo: ArchivoParaIa } | { ok: false; error: string }> {
  if (entrada.size <= 0 || entrada.size > TAMANO_MAXIMO) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }
  const bytes = new Uint8Array(await entrada.arrayBuffer());
  const validado = validarAdjunto(bytes.byteLength, bytes.subarray(0, BYTES_FIRMA), entrada.type);
  if (!validado.ok) return { ok: false, error: ERRORES_IA.ia_archivo_invalido };

  return {
    ok: true,
    archivo: {
      mime: validado.mime,
      base64: Buffer.from(bytes).toString("base64"),
    },
  };
}

async function archivosDesdeFormData(
  formData: FormData,
): Promise<{ ok: true; archivos: ArchivoParaIa[] } | { ok: false; error: string }> {
  const plural = formData.getAll("archivos");
  const entradasCrudas = plural.length > 0 ? plural : formData.getAll("archivo");
  const archivosFile = entradasCrudas.filter(
    (e): e is File => e instanceof File && (e.size > 0 || e.name !== ""),
  );
  if (archivosFile.length > MAX_ARCHIVOS_IA) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }
  const salida: ArchivoParaIa[] = [];
  for (const f of archivosFile) {
    const res = await leerArchivoFile(f);
    if (!res.ok) return res;
    salida.push(res.archivo);
  }
  return { ok: true, archivos: salida };
}

async function archivoDesdeAdjuntoGuardado(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pedidoId: number,
  adjuntoId: string,
): Promise<{ ok: true; archivo: ArchivoParaIa } | { ok: false; error: string }> {
  if (!esIdAdjunto(adjuntoId)) return { ok: false, error: ERRORES_IA.ia_archivo_invalido };

  const { data: adjunto, error } = await supabase
    .from("cob_adjuntos")
    .select("ruta, mime")
    .eq("id", adjuntoId)
    .eq("pedido_id", pedidoId)
    .maybeSingle();
  if (error || !adjunto || !esMimeAdjunto(adjunto.mime)) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }

  const { data: blob, error: dlError } = await supabase.storage
    .from(BUCKET_COBERTURAS)
    .download(adjunto.ruta as string);
  if (dlError || !blob) return { ok: false, error: ERRORES_IA.ia_archivo_invalido };

  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength <= 0 || bytes.byteLength > TAMANO_MAXIMO) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }
  if (tipoPorFirma(bytes.subarray(0, BYTES_FIRMA)) !== adjunto.mime) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }

  return {
    ok: true,
    archivo: {
      mime: adjunto.mime,
      base64: Buffer.from(bytes).toString("base64"),
    },
  };
}

export async function leerCotizacionConIa(
  formData: FormData,
): Promise<ResultadoAccionIa<ResultadoCotizacionIa>> {
  await exigirCoberturas();
  if (!estaIaConfigurada()) return { ok: false, error: ERRORES_IA.ia_no_configurada };
  if (!(formData instanceof FormData)) return { ok: false, error: ERRORES_IA.ia_entrada_invalida };

  const pedidoId = Number(formData.get("pedidoId"));
  if (!esId(pedidoId)) return { ok: false, error: ERRORES_IA.ia_entrada_invalida };

  const textoRaw = formData.get("textoMail");
  const textoMail = typeof textoRaw === "string" ? textoRaw.trim() : "";

  const idsPlural = formData
    .getAll("adjuntoIds")
    .filter((v): v is string => typeof v === "string")
    .map((v) => v.trim())
    .filter(Boolean);
  const idSingularRaw = formData.get("adjuntoId");
  const idSingular = typeof idSingularRaw === "string" ? idSingularRaw.trim() : "";
  const adjuntoIds = Array.from(new Set(idsPlural.length > 0 ? idsPlural : idSingular ? [idSingular] : []));

  const resLocales = await archivosDesdeFormData(formData);
  if (!resLocales.ok) return resLocales;

  const totalArchivos = resLocales.archivos.length + adjuntoIds.length;
  if (totalArchivos > MAX_ARCHIVOS_IA) {
    return { ok: false, error: ERRORES_IA.ia_archivo_invalido };
  }
  if (!textoMail && totalArchivos === 0) {
    return { ok: false, error: ERRORES_IA.ia_entrada_invalida };
  }

  const supabase = await createClient();
  const { data: pedido } = await supabase.from("cob_pedidos").select("id").eq("id", pedidoId).maybeSingle();
  if (!pedido) return { ok: false, error: ERRORES_IA.ia_entrada_invalida };

  const archivos: ArchivoParaIa[] = [...resLocales.archivos];
  for (const adjId of adjuntoIds) {
    const resArch = await archivoDesdeAdjuntoGuardado(supabase, pedidoId, adjId);
    if (!resArch.ok) return resArch;
    archivos.push(resArch.archivo);
  }

  const [{ data: itemsDb }, catalogos] = await Promise.all([
    supabase
      .from("cob_pedido_items")
      .select("id, descripcion, cantidad, cantidad_texto")
      .eq("pedido_id", pedidoId)
      .order("id")
      .limit(100),
    getCatalogos(),
  ]);

  const itemsPedido = ((itemsDb ?? []) as { id: number; descripcion: string; cantidad: number | string; cantidad_texto: string | null }[])
    .map((it) => ({
      id: it.id,
      descripcion: it.descripcion,
      cantidad: Number(it.cantidad) || 1,
      cantidadTexto: it.cantidad_texto,
    }));

  const res = await getLectorDocumentos().leerCotizacion({
    textoMail: textoMail || null,
    archivos,
    itemsPedido,
    drogueriasCatalogo: catalogos.droguerias
      .filter((d) => d.activo)
      .map((d) => ({ id: d.id, nombre: d.nombre })),
  });

  if (!res.ok) return { ok: false, error: ERRORES_IA[res.codigo] };
  return { ok: true, datos: res.datos };
}

export async function leerRecetaConIa(formData: FormData): Promise<ResultadoAccionIa<ResultadoRecetaIa>> {
  await exigirCoberturas();
  if (!estaIaConfigurada()) return { ok: false, error: ERRORES_IA.ia_no_configurada };
  if (!(formData instanceof FormData)) return { ok: false, error: ERRORES_IA.ia_entrada_invalida };

  const resArch = await archivosDesdeFormData(formData);
  if (!resArch.ok) return resArch;
  if (resArch.archivos.length === 0) return { ok: false, error: ERRORES_IA.ia_archivo_invalido };

  const aclaracionRaw = formData.get("textoAclaracion");
  const textoAclaracion =
    typeof aclaracionRaw === "string" && aclaracionRaw.trim() !== ""
      ? aclaracionRaw.trim().slice(0, 500)
      : null;

  const ctx = await getContextoIaReceta();
  const res = await getLectorDocumentos().leerReceta({
    archivos: resArch.archivos,
    textoAclaracion,
    ...ctx,
  });

  if (!res.ok) return { ok: false, error: ERRORES_IA[res.codigo] };

  // Enriquecimiento liviano post-lectura con Alfa Beta (sin agrandar el prompt de Gemini).
  // Solo consulta ítems sin drogaId en cob_drogas; si los primeros resultados coinciden
  // en una única droga clara, completa laboratorio faltante y agrega un aviso orientativo.
  try {
    const supabase = await createClient();
    const avisosExtra: string[] = [];
    const itemsEnriquecidos = await Promise.all(
      res.datos.items.map(async (item) => {
        if (item.drogaId !== null || item.descripcion.trim().length < 3) return item;
        const { data: filas } = await supabase.rpc("cob_alfabeta_buscar", {
          p_consulta: item.descripcion.trim().slice(0, 100),
          p_solo_activos: true,
          p_limite: 3,
        });
        if (!Array.isArray(filas) || filas.length === 0) return item;
        const recs = filas as Record<string, unknown>[];
        const drogasUnicas = new Set(
          recs
            .map((r) => String(r.drogas_texto ?? r.monodroga_texto ?? "").trim().toLowerCase())
            .filter(Boolean),
        );
        if (drogasUnicas.size !== 1) return item;
        const primero = recs[0];
        const drogaRef = String(primero.drogas_texto ?? primero.monodroga_texto ?? "").trim();
        const labRef = typeof primero.laboratorio === "string" && primero.laboratorio.trim() ? primero.laboratorio.trim() : null;
        if (drogaRef && !item.descripcion.toLowerCase().includes(drogaRef.toLowerCase())) {
          avisosExtra.push(`Alfa Beta: "${item.descripcion}" corresponde a ${drogaRef}.`);
        }
        return {
          ...item,
          laboratorio: item.laboratorio ?? labRef,
          drogaNombre: item.drogaNombre ?? (drogaRef || null),
        };
      }),
    );
    return {
      ok: true,
      datos: {
        ...res.datos,
        items: itemsEnriquecidos,
        avisos: avisosExtra.length > 0 ? [...res.datos.avisos, ...avisosExtra] : res.datos.avisos,
      },
    };
  } catch {
    return { ok: true, datos: res.datos };
  }
}

export async function sugerirSurDrogaConIa(entrada: {
  droga: string;
  presentacion?: string;
  diagnostico?: string;
}): Promise<ResultadoAccionIa<ResultadoSugerenciaSurIa>> {
  await exigirCoberturas();
  if (!estaIaConfigurada()) return { ok: false, error: ERRORES_IA.ia_no_configurada };
  if (!entrada || typeof entrada !== "object" || typeof entrada.droga !== "string") {
    return { ok: false, error: ERRORES_IA.ia_entrada_invalida };
  }
  const droga = entrada.droga.trim();
  if (droga.length < 2 || droga.length > 200) {
    return { ok: false, error: ERRORES_IA.ia_entrada_invalida };
  }

  const catalogos = await getCatalogos();
  const res = await getLectorDocumentos().sugerirSurYNormalizar({
    droga,
    presentacion: typeof entrada.presentacion === "string" ? entrada.presentacion.trim().slice(0, 200) : null,
    diagnostico: typeof entrada.diagnostico === "string" ? entrada.diagnostico.trim().slice(0, 200) : null,
    drogasCatalogo: catalogos.drogas.filter((d) => d.activo).map(aCatalogoDrogaIa),
  });

  if (!res.ok) return { ok: false, error: ERRORES_IA[res.codigo] };
  return { ok: true, datos: res.datos };
}
