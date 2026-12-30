// Edge Function "sincronizar-vademecum": descarga e importa el Manual Farmacéutico
// Digital de Alfa Beta (Catálogo Mensual Completo + Actualizaciones Diarias) hacia
// las tablas public.cob_alfabeta_* sin VM ni usuario humano en el portal.
//
// Quién puede llamarla:
//   1) pg_cron (supabase/cron/sincronizar-vademecum.sql) con el header
//      "x-vademecum-secreto" (ALFABETA_SYNC_SECRETO en Secrets y Vault).
//   2) Un usuario interno activo con permiso gestiona_coberturas mediante
//      "Authorization: Bearer <jwt>" (botón "Sincronizar ahora" en /coberturas/vademecum).
//
// Secretos requeridos en Supabase (nunca en el repo ni en logs):
//   - ALFABETA_USUARIO
//   - ALFABETA_CLAVE
//   - ALFABETA_SYNC_SECRETO (32+ caracteres al azar)
//   - SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (inyectados por Supabase)
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  type ArchivoDisponibleAlfaBeta,
  armarLotesProductos,
  armarPaqueteAlfaBeta,
  decidirDescargas,
  type EstadoActualSyncAlfaBeta,
  extraerArchivosZip,
  HEADER_SECRETO_VADEMECUM,
  parsearCatalogoDescargasHtml,
  secretoCorrectoVademecum,
  TAMANO_LOTE_PRODUCTOS,
  URL_DESCARGAS_ALFABETA,
  URL_LOGIN_ALFABETA,
} from "../_shared/alfabeta.ts";

const USER_AGENT = "PortalPensandoSalud-VademecumSync/1.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function extraerCookiesSetCookie(headers: Headers): string {
  const pares: string[] = [];
  const rawList =
    typeof (headers as { getSetCookie?: () => string[] }).getSetCookie === "function"
      ? (headers as { getSetCookie: () => string[] }).getSetCookie()
      : (() => {
          const una = headers.get("set-cookie");
          return una ? una.split(/,(?=[^;,]+?=)/) : [];
        })();
  for (const linea of rawList) {
    const par = linea.split(";")[0]?.trim();
    if (par && par.includes("=")) pares.push(par);
  }
  return pares.join("; ");
}

async function iniciarSesionAlfaBeta(usuario: string, clave: string): Promise<string> {
  const body = new URLSearchParams({ usuario, clave });
  const resp = await fetch(URL_LOGIN_ALFABETA, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: body.toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(25_000),
  });
  const location = resp.headers.get("location") ?? "";
  const cookie = extraerCookiesSetCookie(resp.headers);
  if (resp.status >= 400 || !cookie || /error/i.test(location)) {
    throw new Error("alfabeta_login_fallo");
  }
  return cookie;
}

async function obtenerHtmlDescargas(cookie: string): Promise<string> {
  const resp = await fetch(URL_DESCARGAS_ALFABETA, {
    method: "GET",
    headers: { Cookie: cookie, "User-Agent": USER_AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(25_000),
  });
  if (resp.status !== 200) {
    throw new Error("alfabeta_descargas_no_autorizado");
  }
  const html = await resp.text();
  if (!/procesar\.jsp/i.test(html)) {
    throw new Error("alfabeta_html_inesperado");
  }
  return html;
}

async function descargarZip(cookie: string, url: string): Promise<Uint8Array> {
  const resp = await fetch(url, {
    method: "GET",
    headers: { Cookie: cookie, "User-Agent": USER_AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(90_000),
  });
  if (resp.status !== 200) {
    throw new Error("alfabeta_descarga_fallo");
  }
  const ab = await resp.arrayBuffer();
  return new Uint8Array(ab);
}

type Autorizacion =
  | { ok: true; origen: "cron"; ejecutadoPor: null }
  | { ok: true; origen: "manual_remoto"; ejecutadoPor: string }
  | { ok: false };

async function autorizarSolicitud(
  req: Request,
  supabaseUrl: string,
  anonKey: string,
): Promise<Autorizacion> {
  const secretoHeader = req.headers.get(HEADER_SECRETO_VADEMECUM);
  const secretoEsperado = Deno.env.get("ALFABETA_SYNC_SECRETO");
  if (secretoHeader && (await secretoCorrectoVademecum(secretoHeader, secretoEsperado))) {
    return { ok: true, origen: "cron", ejecutadoPor: null };
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (authHeader.toLowerCase().startsWith("bearer ") && anonKey) {
    const cliente = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await cliente.auth.getUser();
    if (userErr || !userData.user) return { ok: false };
    const { data: puede, error: permErr } = await cliente.rpc("cob_alfabeta_puede_sincronizar");
    if (permErr || puede !== true) return { ok: false };
    return { ok: true, origen: "manual_remoto", ejecutadoPor: userData.user.id };
  }

  return { ok: false };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "metodo_no_permitido" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
  const abUsuario = Deno.env.get("ALFABETA_USUARIO")?.trim() ?? "";
  const abClave = Deno.env.get("ALFABETA_CLAVE")?.trim() ?? "";

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("sincronizar-vademecum: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    return json({ ok: false, error: "sin_configuracion" }, 500);
  }

  const auth = await autorizarSolicitud(req, supabaseUrl, anonKey);
  if (!auth.ok) return json({ ok: false, error: "no_autorizado" }, 401);

  if (!abUsuario || !abClave) {
    console.error("sincronizar-vademecum: faltan credenciales de Alfa Beta");
    return json({ ok: false, error: "sin_credenciales_alfabeta" }, 500);
  }

  let opciones: { forzarMensual?: boolean; forzar?: boolean } = {};
  try {
    const crudo = await req.text();
    if (crudo.trim()) {
      const parsed = JSON.parse(crudo) as Record<string, unknown>;
      opciones = {
        forzarMensual: parsed.forzarMensual === true,
        forzar: parsed.forzar === true,
      };
    }
  } catch {
    // Cuerpo vacío o no JSON: usar opciones por defecto.
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const inicioMs = Date.now();
  let syncId: number | null = null;
  let totalProductos = 0;
  let totalMonodrogas = 0;
  let totalPrecios = 0;

  try {
    const cookie = await iniciarSesionAlfaBeta(abUsuario, abClave);
    const html = await obtenerHtmlDescargas(cookie);
    const disponibles = parsearCatalogoDescargasHtml(html);
    if (!disponibles) {
      throw new Error("alfabeta_sin_archivos");
    }

    const { data: estadoRaw, error: errEstado } = await admin.rpc("cob_alfabeta_sync_estado");
    if (errEstado || !estadoRaw || typeof estadoRaw !== "object") {
      throw new Error("error_base_estado");
    }
    const er = estadoRaw as Record<string, unknown>;
    const estado: EstadoActualSyncAlfaBeta = {
      totalProductos: typeof er.total_productos === "number" ? er.total_productos : 0,
      ultimaEdicionMensual: typeof er.ultima_edicion_mensual === "number" ? er.ultima_edicion_mensual : null,
      ultimoAlfabetaId: typeof er.ultimo_alfabeta_id === "number" ? er.ultimo_alfabeta_id : null,
    };

    const requiereCargaMensual =
      estado.totalProductos <= 0 || estado.ultimaEdicionMensual !== disponibles.edicion;

    // La Edge Function corre siempre en modo soloDiario para respetar el tope de
    // 2 s de CPU de Supabase Cloud; el catálogo mensual completo (~6,9 MB / 54k
    // filas) se carga con scripts/sincronizar-vademecum.mjs (GitHub Actions).
    const plan: ArchivoDisponibleAlfaBeta[] = decidirDescargas(estado, disponibles, {
      forzar: opciones.forzar,
      soloDiario: true,
    });
    if (plan.length === 0) {
      const ms = Date.now() - inicioMs;
      console.log(`sincronizar-vademecum: sin_cambios edicion=${disponibles.edicion} ultimo_id=${estado.ultimoAlfabetaId} ms=${ms}`);
      return json({
        ok: true,
        estado: "sin_cambios",
        edicion: disponibles.edicion,
        ultimo_id: estado.ultimoAlfabetaId,
        requiere_carga_mensual: requiereCargaMensual,
        duracion_ms: ms,
      });
    }

    const ultimoArchivo = plan[plan.length - 1];
    const tipoCorrida: "mensual" | "diario" | "mixto" =
      plan.length > 1 ? "mixto" : ultimoArchivo.tipo;

    const { data: idCreado, error: errInit } = await admin.rpc("cob_alfabeta_sync_iniciar", {
      p_origen: auth.origen,
      p_ejecutado_por: auth.ejecutadoPor,
      p_edicion: disponibles.edicion,
      p_alfabeta_id: ultimoArchivo.id,
      p_tipo: tipoCorrida,
      p_archivo: `${ultimoArchivo.nombre}.zip`,
    });
    if (errInit || typeof idCreado !== "number") {
      throw new Error("error_base_inicio");
    }
    syncId = idCreado;

    for (const item of plan) {
      let zipBytes: Uint8Array | null = await descargarZip(cookie, item.url);
      let archivos = await extraerArchivosZip(zipBytes);
      zipBytes = null;

      let paquete = armarPaqueteAlfaBeta(archivos);
      archivos = new Map();

      const { data: monoCount, error: errMaestros } = await admin.rpc("cob_alfabeta_sync_maestros", {
        p_datos: paquete.maestros,
      });
      if (errMaestros) throw new Error("error_base_maestros");
      if (typeof monoCount === "number") totalMonodrogas += monoCount;

      const lotes = armarLotesProductos(paquete.productos, TAMANO_LOTE_PRODUCTOS);
      paquete = { maestros: paquete.maestros, productos: [] };

      for (const lote of lotes) {
        const { data: resLote, error: errLote } = await admin.rpc("cob_alfabeta_sync_lote", {
          p_lote: lote,
        });
        if (errLote) throw new Error("error_base_lote");
        if (resLote && typeof resLote === "object") {
          const r = resLote as Record<string, unknown>;
          if (typeof r.productos === "number") totalProductos += r.productos;
          if (typeof r.precios_actualizados === "number") totalPrecios += r.precios_actualizados;
        }
      }
    }

    await admin.rpc("cob_alfabeta_sync_cerrar", {
      p_sync_id: syncId,
      p_estado: "ok",
      p_productos: totalProductos,
      p_monodrogas: totalMonodrogas,
      p_precios: totalPrecios,
      p_error: null,
    });

    const ms = Date.now() - inicioMs;
    console.log(
      `sincronizar-vademecum: ok edicion=${disponibles.edicion} tipo=${tipoCorrida} id=${ultimoArchivo.id} prod=${totalProductos} mono=${totalMonodrogas} precios=${totalPrecios} ms=${ms}`,
    );
    return json({
      ok: true,
      estado: "ok",
      edicion: disponibles.edicion,
      tipo: tipoCorrida,
      ultimo_id: ultimoArchivo.id,
      productos_procesados: totalProductos,
      monodrogas_procesadas: totalMonodrogas,
      drogas_precio_actualizado: totalPrecios,
      requiere_carga_mensual: requiereCargaMensual,
      duracion_ms: ms,
    });
  } catch (e) {
    const codigo = e instanceof Error && /^[a-z0-9_]{3,60}$/.test(e.message) ? e.message : "error_sync";
    console.error(`sincronizar-vademecum: error codigo=${codigo}`);
    if (syncId !== null) {
      await admin.rpc("cob_alfabeta_sync_cerrar", {
        p_sync_id: syncId,
        p_estado: "error",
        p_productos: totalProductos,
        p_monodrogas: totalMonodrogas,
        p_precios: totalPrecios,
        p_error: codigo,
      });
    }
    return json({ ok: false, error: codigo }, 500);
  }
});
