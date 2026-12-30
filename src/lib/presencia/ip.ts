// Ubicación por IP (Task 8). Server-only: lee headers del proxy, consulta
// ipapi.co best-effort y cachea 24 h en `presencia_ips` vía RPC.
// NADA de PII en logs: acá no se loguea ip/ciudad/lat/lng; solo `null` o error.
//
// Fuentes, en orden:
//   1. `x-vercel-forwarded-for` / `x-forwarded-for` / `x-real-ip` para la IP;
//   2. headers `x-vercel-ip-*` (ciudad/región/país/lat/lng) cuando existen;
//   3. caché Postgres `presencia_ip_leer` (fresca <24 h);
//   4. ipapi.co `https://ipapi.co/<ip>/json/` con timeout corto + `presencia_ip_guardar`.
// Si algo falla: `null`, sin frenar el inicio de presencia.

export type Ubicacion = {
  ciudad: string | null;
  provincia: string | null;
  pais: string | null;
  lat: number | null;
  lng: number | null;
};

export type CabecerasPeticion =
  | { get(name: string): string | null }
  | Record<string, string | string[] | null | undefined>;

export const TTL_CACHE_IP_MS = 24 * 60 * 60 * 1000; // caché Postgres 24 h
export const TIMEOUT_IPAPI_MS = 2_500; // timeout corto, best-effort

const IPAPI_URL = "https://ipapi.co"; // host fijo, nunca sale del usuario

// ---------- Headers ----------

function obtenerHeader(headers: CabecerasPeticion | null | undefined, nombre: string): string | null {
  if (!headers) return null;
  const nombreLower = nombre.toLowerCase();

  try {
    if (typeof (headers as { get?: unknown }).get === "function") {
      const valor = (headers as { get(name: string): string | null }).get(nombre);
      return valor == null || valor === "" ? null : valor;
    }
  } catch {
    return null;
  }

  const registro = headers as Record<string, string | string[] | null | undefined>;
  let valor: string | string[] | null | undefined = registro[nombre] ?? registro[nombreLower];
  if (valor == null) {
    for (const [clave, candidato] of Object.entries(registro)) {
      if (clave.toLowerCase() === nombreLower) {
        valor = candidato;
        break;
      }
    }
  }
  if (Array.isArray(valor)) valor = valor[0] ?? null;
  return typeof valor === "string" && valor !== "" ? valor : null;
}

function primeraIp(valor: string): string | null {
  const primera = valor.split(",")[0]?.trim() ?? "";
  if (!primera) return null;
  return primera;
}

function sinPuertoIpv4(ip: string): string {
  // `1.2.3.4:1234` → `1.2.3.4`; el resto queda como vino.
  const m = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(ip);
  return m?.[1] ?? ip;
}

export function esIpLocal(ip: string): boolean {
  const l = ip.trim().toLowerCase();
  if (!l) return true;
  if (l === "localhost" || l === "unknown" || l === "0.0.0.0" || l === "::" || l === "::1") return true;
  if (l.startsWith("127.")) return true;
  if (l.startsWith("::ffff:127.")) return true;
  if (l === "::ffff:7f00:1" || l.startsWith("::ffff:7f")) return true;
  return false;
}

export function ipDePeticion(headers: CabecerasPeticion | null | undefined): string | null {
  if (!headers) return null;

  const fuentes = ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"];
  for (const fuente of fuentes) {
    const cruda = obtenerHeader(headers, fuente);
    if (!cruda) continue;
    const ip = sinPuertoIpv4(primeraIp(cruda) ?? "");
    if (!ip) continue;
    if (esIpLocal(ip)) continue; // local → `null` ("Desarrollo local")
    return ip;
  }
  return null;
}

// ---------- IP básica + seguridad SSRF ----------

function ipv4Partes(ip: string): number[] | null {
  const partes = ip.split(".");
  if (partes.length !== 4) return null;
  const nums: number[] = [];
  for (const parte of partes) {
    if (!/^(0|[1-9]\d{0,2})$/.test(parte)) return null;
    const n = Number(parte);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function esIPv6(ip: string): boolean {
  if (!ip.includes(":") || ip.includes("%") || ip.includes("/")) return false;
  try {
    new URL(`http://[${ip}]/`);
    return true;
  } catch {
    return false;
  }
}

function ipValida(ip: string): boolean {
  return ipv4Partes(ip) !== null || esIPv6(ip);
}

function esIPv4NoPublica(partes: number[]): boolean {
  const [a, b] = partes;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 192 && b === 0 && partes[2] === 0) return true; // 192.0.0.0/24
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  return false;
}

function esIPv6NoPublica(ip: string): boolean {
  const l = ip.toLowerCase();
  if (l === "::1") return true;
  if (l.startsWith("fc") || l.startsWith("fd")) return true; // ULA
  if (l.startsWith("fe80")) return true; // link-local
  if (l.startsWith("::ffff:")) return true; // IPv4 mapeada: validar la IPv4 aparte si hiciera falta
  return false;
}

function esIPPublica(ip: string): boolean {
  const v4 = ipv4Partes(ip);
  if (v4) return !esIPv4NoPublica(v4);
  if (esIPv6(ip)) return !esIPv6NoPublica(ip);
  return false;
}

// ---------- Caché 24 h ----------

export function cacheVigente(
  consultadoEn: string | Date | null | undefined,
  ahoraMs: number = Date.now(),
  ttlMs: number = TTL_CACHE_IP_MS,
): boolean {
  if (!consultadoEn || !Number.isFinite(ahoraMs) || !Number.isFinite(ttlMs)) return false;
  const consultadoMs =
    consultadoEn instanceof Date ? consultadoEn.getTime() : new Date(consultadoEn).getTime();
  if (!Number.isFinite(consultadoMs)) return false;
  const edad = ahoraMs - consultadoMs;
  return edad >= 0 && edad < ttlMs;
}

// ---------- Ubicación ----------

function texto(valor: unknown): string | null {
  return typeof valor === "string" && valor.trim() ? valor.trim() : null;
}

function numeroONull(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string" && valor.trim()) {
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normalizarUbicacion(valor: Ubicacion | null | undefined): Ubicacion | null {
  if (!valor) return null;
  const ubicacion: Ubicacion = {
    ciudad: texto(valor.ciudad),
    provincia: texto(valor.provincia),
    pais: texto(valor.pais),
    lat: numeroONull(valor.lat),
    lng: numeroONull(valor.lng),
  };
  return ubicacionValida(ubicacion) ? ubicacion : null;
}

export function ubicacionValida(valor: Ubicacion | null | undefined): valor is Ubicacion {
  if (!valor) return false;
  return Boolean(valor.ciudad || valor.provincia || valor.pais || (valor.lat != null && valor.lng != null));
}

function decodificar(valor: string | null): string | null {
  if (!valor) return null;
  try {
    return decodeURIComponent(valor);
  } catch {
    return valor;
  }
}

// Headers de Vercel (`x-vercel-ip-*`) como fuente primaria en producción.
export function ubicacionVercel(headers: CabecerasPeticion | null | undefined): Ubicacion | null {
  if (!headers) return null;
  const ubicacion: Ubicacion = {
    ciudad: decodificar(texto(obtenerHeader(headers, "x-vercel-ip-city"))),
    provincia: decodificar(texto(obtenerHeader(headers, "x-vercel-ip-country-region"))),
    pais: decodificar(texto(obtenerHeader(headers, "x-vercel-ip-country"))),
    lat: numeroONull(obtenerHeader(headers, "x-vercel-ip-latitude")),
    lng: numeroONull(obtenerHeader(headers, "x-vercel-ip-longitude")),
  };
  return ubicacionValida(ubicacion) ? ubicacion : null;
}

// ipapi.co → `Ubicacion`. `error: true`, vacío o inválido → `null`. Puro.
export function ubicacionDesdeIpapi(crudo: unknown): Ubicacion | null {
  if (!crudo || typeof crudo !== "object") return null;
  const datos = crudo as Record<string, unknown>;
  if (datos.error === true) return null;

  return normalizarUbicacion({
    ciudad: texto(datos.city),
    provincia: texto(datos.region),
    pais: texto(datos.country_name) ?? texto(datos.country),
    lat: numeroONull(datos.latitude),
    lng: numeroONull(datos.longitude),
  });
}

// Orden puro y testeable: caché → remoto; remoto exitoso se guarda.
// Los `try/catch` hacen que NINGUNA falla frene; `null` = sin ubicación.
export async function resolverConFallback(
  leerCache: () => Promise<Ubicacion | null>,
  consultarFallback: () => Promise<Ubicacion | null>,
  guardarFallback?: (ubicacion: Ubicacion) => Promise<void>,
): Promise<Ubicacion | null> {
  try {
    const cache = normalizarUbicacion(await leerCache());
    if (cache) return cache;
  } catch {
    // caché caída / sin migración → intentar remoto best-effort
  }

  let remoto: Ubicacion | null = null;
  try {
    remoto = normalizarUbicacion(await consultarFallback());
  } catch {
    remoto = null; // falla remota → `fuente: 'ninguna'`, sin frenar
  }
  if (!remoto) return null;

  if (guardarFallback) {
    try {
      await guardarFallback(remoto);
    } catch {
      // no poder cachear no impide usar la ubicación recién resuelta
    }
  }
  return remoto;
}

async function leerCacheIp(ip: string): Promise<Ubicacion | null> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("presencia_ip_leer", { p_ip: ip });
  if (error || !Array.isArray(data) || data.length === 0) return null;

  const fila = data[0] as Record<string, unknown>;
  // La RPC filtra `consultado_en > now() - interval '24 hours'`; además se
  // verifica TTL acá con `cacheVigente` (misma ventana, testeable).
  const consultadoEn = typeof fila.consultado_en === "string" ? fila.consultado_en : null;
  if (consultadoEn && !cacheVigente(consultadoEn)) return null;

  return normalizarUbicacion({
    ciudad: texto(fila.ciudad),
    provincia: texto(fila.provincia),
    pais: texto(fila.pais),
    lat: numeroONull(fila.lat),
    lng: numeroONull(fila.lng),
  });
}

async function consultarIpapi(ip: string): Promise<Ubicacion | null> {
  if (!ipValida(ip) || esIpLocal(ip) || !esIPPublica(ip)) return null;
  const url = `${IPAPI_URL}/${encodeURIComponent(ip)}/json/`;

  const respuesta = await fetch(url, {
    method: "GET",
    headers: { accept: "application/json", "user-agent": "portal-presencia" },
    redirect: "error", // no seguir redirects: host allowlist + SSRF
    signal: AbortSignal.timeout(TIMEOUT_IPAPI_MS),
  });
  if (!respuesta.ok) return null;
  const crudo: unknown = await respuesta.json();
  return ubicacionDesdeIpapi(crudo);
}

async function guardarCacheIp(ip: string, ubicacion: Ubicacion): Promise<void> {
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { error } = await supabase.rpc("presencia_ip_guardar", {
    p_ip: ip,
    p_ciudad: ubicacion.ciudad,
    p_provincia: ubicacion.provincia,
    p_pais: ubicacion.pais,
    p_lat: ubicacion.lat,
    p_lng: ubicacion.lng,
  });
  if (error) return; // best-effort; no se loguea nada con PII
}

// `resolverUbicacion(ip)`: caché Postgres 24 h → ipapi.co timeout corto.
// `null` si no hay IP válida, no hay caché + remoto, o algo falla.
export async function resolverUbicacion(ip: string | null | undefined): Promise<Ubicacion | null> {
  const ipLimpia = typeof ip === "string" ? ip.trim() : "";
  if (!ipLimpia || esIpLocal(ipLimpia)) return null;
  if (!ipValida(ipLimpia)) return null;
  if (!esIPPublica(ipLimpia)) return null;

  return resolverConFallback(
    () => leerCacheIp(ipLimpia),
    () => consultarIpapi(ipLimpia),
    (ubicacion) => guardarCacheIp(ipLimpia, ubicacion),
  );
}
