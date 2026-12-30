// Sincronización completa (Catálogo Mensual + Actualizaciones Diarias) del
// Manual Farmacéutico Digital de Alfa Beta hacia Supabase.
//
// Por qué existe este script además de la Edge Function:
//   El catálogo mensual completo (~6,9 MB .zip / ~54.500 presentaciones) supera
//   el límite de 2 s de CPU de Supabase Edge Functions. Este script corre sin
//   límite de CPU/RAM desde GitHub Actions (.github/workflows/sincronizar-vademecum.yml)
//   o desde local con Node 22+.
//
// Uso:
//   node --experimental-strip-types scripts/sincronizar-vademecum.mjs [--forzar] [--forzar-mensual]
//
// Variables de entorno requeridas (nunca hardcodear ni loguear):
//   - ALFABETA_USUARIO
//   - ALFABETA_CLAVE
//   - SUPABASE_URL
//   - SUPABASE_SERVICE_ROLE_KEY
import {
  armarLotesProductos,
  armarPaqueteAlfaBeta,
  decidirDescargas,
  extraerArchivosZip,
  parsearCatalogoDescargasHtml,
  TAMANO_LOTE_PRODUCTOS,
  URL_DESCARGAS_ALFABETA,
  URL_LOGIN_ALFABETA,
} from "../src/lib/coberturas/alfabeta.ts";

const USER_AGENT = "PortalPensandoSalud-VademecumSync/1.0";

const args = new Set(process.argv.slice(2));
const forzar = args.has("--forzar") || process.env.FORZAR === "true";
const forzarMensual = args.has("--forzar-mensual") || process.env.FORZAR_MENSUAL === "true";

const abUsuario = process.env.ALFABETA_USUARIO?.trim() ?? "";
const abClave = process.env.ALFABETA_CLAVE?.trim() ?? "";
const supabaseUrl = (process.env.SUPABASE_URL?.trim() ?? "").replace(/\/+$/, "");
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";

if (!abUsuario || !abClave || !supabaseUrl || !serviceRoleKey) {
  console.error("Faltan variables requeridas: ALFABETA_USUARIO, ALFABETA_CLAVE, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

function extraerCookies(headers) {
  const rawList =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : (() => {
          const una = headers.get("set-cookie");
          return una ? una.split(/,(?=[^;,]+?=)/) : [];
        })();
  const pares = [];
  for (const linea of rawList) {
    const par = linea.split(";")[0]?.trim();
    if (par && par.includes("=")) pares.push(par);
  }
  return pares.join("; ");
}

async function rpc(nombre, body = {}, intentos = 3) {
  let ultimoErr = "error_rpc";
  for (let intento = 1; intento <= intentos; intento++) {
    try {
      const r = await fetch(`${supabaseUrl}/rest/v1/rpc/${nombre}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
      const text = await r.text();
      if (r.ok) return text ? JSON.parse(text) : null;

      let pgCode = "";
      try {
        const j = JSON.parse(text);
        if (typeof j?.code === "string" && /^[A-Z0-9_]{2,16}$/i.test(j.code)) {
          pgCode = `_${j.code}`;
        }
      } catch {
        // Ignorar cuerpo no JSON.
      }
      ultimoErr = `rpc_${nombre}_${r.status}${pgCode}`;
      // Solo reintentar errores transitorios de servidor (5xx) o timeout (57014).
      if (r.status < 500 || (pgCode && pgCode !== "_57014" && pgCode !== "_53300" && pgCode !== "_53400")) {
        throw new Error(ultimoErr);
      }
    } catch (e) {
      if (e instanceof Error && /^rpc_/.test(e.message) && !/(_5\d\d|_57014|_53300|_53400)$/.test(e.message)) {
        throw e;
      }
      if (e instanceof Error && /^rpc_/.test(e.message)) ultimoErr = e.message;
      else ultimoErr = `rpc_${nombre}_red`;
    }
    if (intento < intentos) {
      console.warn(`  reintento ${intento}/${intentos - 1} en ${nombre} (${ultimoErr})`);
      await new Promise((res) => setTimeout(res, 1500 * intento));
    }
  }
  throw new Error(ultimoErr);
}

async function iniciarSesionAlfaBeta() {
  const resp = await fetch(URL_LOGIN_ALFABETA, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: new URLSearchParams({ usuario: abUsuario, clave: abClave }).toString(),
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  const location = resp.headers.get("location") ?? "";
  const cookie = extraerCookies(resp.headers);
  if (resp.status >= 400 || !cookie || /error/i.test(location)) {
    throw new Error("alfabeta_login_fallo");
  }
  return cookie;
}

async function obtenerHtmlDescargas(cookie) {
  const resp = await fetch(URL_DESCARGAS_ALFABETA, {
    method: "GET",
    headers: { Cookie: cookie, "User-Agent": USER_AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  if (resp.status !== 200) throw new Error("alfabeta_descargas_no_autorizado");
  const html = await resp.text();
  if (!/procesar\.jsp/i.test(html)) throw new Error("alfabeta_html_inesperado");
  return html;
}

async function descargarZip(cookie, url) {
  const resp = await fetch(url, {
    method: "GET",
    headers: { Cookie: cookie, "User-Agent": USER_AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(120_000),
  });
  if (resp.status !== 200) throw new Error("alfabeta_descarga_fallo");
  return new Uint8Array(await resp.arrayBuffer());
}

const inicioMs = Date.now();
let syncId = null;
let totalProductos = 0;
let totalMonodrogas = 0;
let totalPrecios = 0;

try {
  const cookie = await iniciarSesionAlfaBeta();
  const html = await obtenerHtmlDescargas(cookie);
  const disponibles = parsearCatalogoDescargasHtml(html);
  if (!disponibles) throw new Error("alfabeta_sin_archivos");

  const er = await rpc("cob_alfabeta_sync_estado");
  const estado = {
    totalProductos: typeof er?.total_productos === "number" ? er.total_productos : 0,
    ultimaEdicionMensual: typeof er?.ultima_edicion_mensual === "number" ? er.ultima_edicion_mensual : null,
    ultimoAlfabetaId: typeof er?.ultimo_alfabeta_id === "number" ? er.ultimo_alfabeta_id : null,
  };

  const plan = decidirDescargas(estado, disponibles, { forzar, forzarMensual });
  if (plan.length === 0) {
    console.log(
      `sincronizar-vademecum: sin_cambios edicion=${disponibles.edicion} ultimo_id=${estado.ultimoAlfabetaId} total=${estado.totalProductos} ms=${Date.now() - inicioMs}`,
    );
  } else {
    const ultimo = plan[plan.length - 1];
    const tipo = plan.length > 1 ? "mixto" : ultimo.tipo;
    syncId = await rpc("cob_alfabeta_sync_iniciar", {
      p_origen: "cron",
      p_ejecutado_por: null,
      p_edicion: disponibles.edicion,
      p_alfabeta_id: ultimo.id,
      p_tipo: tipo,
      p_archivo: `${ultimo.nombre}.zip`,
    });

    for (const item of plan) {
      const tItem = Date.now();
      const bytes = await descargarZip(cookie, item.url);
      const archivos = await extraerArchivosZip(bytes);
      const paquete = armarPaqueteAlfaBeta(archivos);

      const mono = await rpc("cob_alfabeta_sync_maestros", { p_datos: paquete.maestros });
      if (typeof mono === "number") totalMonodrogas += mono;

      const lotes = armarLotesProductos(paquete.productos, Math.min(TAMANO_LOTE_PRODUCTOS, 400));
      for (let idx = 0; idx < lotes.length; idx++) {
        const res = await rpc("cob_alfabeta_sync_lote", { p_lote: lotes[idx] });
        if (typeof res?.productos === "number") totalProductos += res.productos;
        if (typeof res?.precios_actualizados === "number") totalPrecios += res.precios_actualizados;
        if ((idx + 1) % 25 === 0 || idx + 1 === lotes.length) {
          console.log(`  progreso tipo=${item.tipo} lote=${idx + 1}/${lotes.length} acum=${totalProductos}`);
        }
      }

      console.log(
        `  aplicado tipo=${item.tipo} id=${item.id} archivo=${item.nombre}.zip filas=${paquete.productos.length} lotes=${lotes.length} ms=${Date.now() - tItem}`,
      );
    }

    await rpc("cob_alfabeta_sync_cerrar", {
      p_sync_id: syncId,
      p_estado: "ok",
      p_productos: totalProductos,
      p_monodrogas: totalMonodrogas,
      p_precios: totalPrecios,
      p_error: null,
    });

    console.log(
      `sincronizar-vademecum: ok edicion=${disponibles.edicion} tipo=${tipo} ultimo_id=${ultimo.id} productos=${totalProductos} monodrogas=${totalMonodrogas} precios=${totalPrecios} ms=${Date.now() - inicioMs}`,
    );
  }
} catch (e) {
  const codigo = e instanceof Error && /^[a-z0-9_]{3,60}$/.test(e.message) ? e.message : "error_sync";
  console.error(`sincronizar-vademecum: error codigo=${codigo}`);
  if (syncId !== null) {
    try {
      await rpc("cob_alfabeta_sync_cerrar", {
        p_sync_id: syncId,
        p_estado: "error",
        p_productos: totalProductos,
        p_monodrogas: totalMonodrogas,
        p_precios: totalPrecios,
        p_error: codigo,
      });
    } catch {
      // No ocultar el error original si además falló el cierre.
    }
  }
  process.exit(1);
}
