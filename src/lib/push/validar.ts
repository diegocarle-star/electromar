// Funciones puras para notificaciones Web Push (validación de suscripción,
// decodificación VAPID, armado de notificación y detección de soporte).
// Sin "server-only" ni imports con "@/": se prueban directo en Node.

import { comoInstalar } from "../instalar/plataforma";
import { TEXTOS_PUSH } from "./textos";

export type SuscripcionPushInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type ContenidoPushTarea = {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  url: string;
};

export type PermisoNotificacion = "default" | "granted" | "denied";

export type SoportePush =
  | "instalar-primero-ios"
  | "no-compatible"
  | "sin-clave"
  | "bloqueado"
  | "otorgado"
  | "disponible";

const CLAVE_BASE64 = /^[A-Za-z0-9+/_-]+={0,2}$/;
const TOKEN_CLAVE = /^[A-Za-z0-9+/=_-]+$/;
const ALFABETO_BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Rechaza destinos locales o de red privada para no aceptar endpoints falsos
// que apunten a direcciones internas desde el servidor.
export function esHostPublico(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!h || !h.includes(".") || h.startsWith("[")) return false;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return false;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    const c = Number(ipv4[3]);
    const d = Number(ipv4[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return false;
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}

export function validarSuscripcionPush(
  entrada: unknown,
): { ok: true; datos: SuscripcionPushInput } | { ok: false; error: string } {
  if (typeof entrada !== "object" || entrada === null) {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }
  const obj = entrada as Record<string, unknown>;
  const keys =
    typeof obj.keys === "object" && obj.keys !== null ? (obj.keys as Record<string, unknown>) : undefined;

  const endpointRaw = obj.endpoint;
  const p256dhRaw = keys ? keys.p256dh : obj.p256dh;
  const authRaw = keys ? keys.auth : obj.auth;

  if (typeof endpointRaw !== "string" || typeof p256dhRaw !== "string" || typeof authRaw !== "string") {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }

  const endpoint = endpointRaw.trim();
  const p256dh = p256dhRaw.trim();
  const auth = authRaw.trim();

  if (endpoint.length < 12 || endpoint.length > 2048 || /\s/.test(endpoint)) {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }
  if (url.protocol !== "https:" || !esHostPublico(url.hostname)) {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }

  if (p256dh.length < 16 || p256dh.length > 256 || !TOKEN_CLAVE.test(p256dh)) {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }
  if (auth.length < 8 || auth.length > 128 || !TOKEN_CLAVE.test(auth)) {
    return { ok: false, error: TEXTOS_PUSH.errorDatos };
  }

  return { ok: true, datos: { endpoint, p256dh, auth } };
}

// Decodifica una clave pública VAPID (base64url o base64) a Uint8Array sobre
// ArrayBuffer concreto, como pide PushManager.subscribe en TypeScript 5.9.
export function claveVapidABytes(claveBase64Url: string): Uint8Array<ArrayBuffer> | null {
  const limpia = claveBase64Url.trim();
  if (!limpia || !CLAVE_BASE64.test(limpia)) return null;

  const std = limpia.replace(/-/g, "+").replace(/_/g, "/");
  const sinRelleno = std.replace(/=+$/, "");
  if (sinRelleno.length % 4 === 1) return null;

  const gruposCompletos = Math.floor(sinRelleno.length / 4);
  const resto = sinRelleno.length % 4;
  const totalBytes = gruposCompletos * 3 + (resto === 2 ? 1 : resto === 3 ? 2 : 0);
  if (totalBytes === 0) return null;

  const buffer = new ArrayBuffer(totalBytes);
  const salida = new Uint8Array(buffer);
  let pos = 0;

  for (let i = 0; i < sinRelleno.length; i += 4) {
    const c1 = ALFABETO_BASE64.indexOf(sinRelleno[i]);
    const c2 = ALFABETO_BASE64.indexOf(sinRelleno[i + 1]);
    const c3 = i + 2 < sinRelleno.length ? ALFABETO_BASE64.indexOf(sinRelleno[i + 2]) : 0;
    const c4 = i + 3 < sinRelleno.length ? ALFABETO_BASE64.indexOf(sinRelleno[i + 3]) : 0;
    if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) return null;

    const bloque = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    salida[pos++] = (bloque >> 16) & 0xff;
    if (i + 2 < sinRelleno.length) salida[pos++] = (bloque >> 8) & 0xff;
    if (i + 3 < sinRelleno.length) salida[pos++] = bloque & 0xff;
  }

  return salida;
}

export function armarContenidoPushTarea({
  id,
  titulo,
}: {
  id: number;
  titulo: string;
}): ContenidoPushTarea {
  const limpio = titulo.replace(/\s+/g, " ").trim();
  const cuerpo =
    limpio.length === 0
      ? TEXTOS_PUSH.notificacionCuerpoGenerico
      : limpio.length > 80
        ? `${limpio.slice(0, 79).trimEnd()}…`
        : limpio;

  const idValido = Number.isSafeInteger(id) && id > 0;
  return {
    title: TEXTOS_PUSH.notificacionTitulo,
    body: cuerpo,
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `tarea-${id}` : "tarea-nueva",
    url: idValido ? `/tareas/${id}` : "/tareas",
  };
}

export type TipoPushHoraExtra = "nueva" | "rendida" | "aprobada" | "rechazada" | "reabierta" | "anulada";

const TITULO_PUSH_HE: Record<TipoPushHoraExtra, string> = {
  nueva: "Nuevo pedido de horas extra",
  rendida: "Rendición de horas extra cargada",
  aprobada: "Horas extra aprobadas",
  rechazada: "Horas extra rechazadas",
  reabierta: "Rendición de horas extra reabierta",
  anulada: "Pedido de horas extra anulado",
};

export function armarContenidoPushHoraExtra({
  id,
  tipo,
  detalle,
  paraAdmin,
}: {
  id: number;
  tipo: TipoPushHoraExtra;
  detalle: string;
  paraAdmin: boolean;
}): ContenidoPushTarea {
  const limpio = detalle.replace(/\s+/g, " ").trim();
  const cuerpo =
    limpio.length === 0
      ? "Abrí el portal para verlo."
      : limpio.length > 90
        ? `${limpio.slice(0, 89).trimEnd()}…`
        : limpio;

  const idValido = Number.isSafeInteger(id) && id > 0;
  const base = paraAdmin ? "/admin/horas-extra" : "/mi-jornada/horas-extra";
  return {
    title: TITULO_PUSH_HE[tipo],
    body: cuerpo,
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `he-${paraAdmin ? "adm" : "usr"}-${id}-${tipo}` : `he-${tipo}`,
    url: idValido ? `${base}/${id}` : base,
  };
}

// Inasistencias son datos de salud: el aviso nunca lleva nombre, motivo ni estado.
export function armarContenidoPushInasistencia({ id, paraAdmin }: { id: number; paraAdmin: boolean }): ContenidoPushTarea {
  const idValido = Number.isSafeInteger(id) && id > 0;
  const base = paraAdmin ? "/admin/inasistencias" : "/mi-jornada/inasistencias";
  return {
    title: paraAdmin ? "Hay un aviso de inasistencia" : "Se actualizó tu inasistencia",
    body: "Abrí el portal para verlo.",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `ina-${paraAdmin ? "adm" : "usr"}-${id}` : "ina",
    url: idValido ? `${base}/${id}` : base,
  };
}

// Permisos por horas: igual de genérico, sin nombre, motivo, horario ni estado.
export function armarContenidoPushPermiso({ id, paraAdmin }: { id: number; paraAdmin: boolean }): ContenidoPushTarea {
  const idValido = Number.isSafeInteger(id) && id > 0;
  const base = paraAdmin ? "/admin/inasistencias" : "/mi-jornada/inasistencias";
  return {
    title: paraAdmin ? "Hay un pedido de permiso" : "Se actualizó tu permiso",
    body: "Abrí el portal para verlo.",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `per-${paraAdmin ? "adm" : "usr"}-${id}` : "per",
    url: idValido ? `${base}/permiso/${id}` : base,
  };
}

// Avisos directos pueden llevar datos de salud: el aviso no dice de quién ni de qué.
export function armarContenidoPushAvisoDirecto({ id }: { id: number }): ContenidoPushTarea {
  const idValido = Number.isSafeInteger(id) && id > 0;
  return {
    title: "Tenés una novedad en Avisos directos",
    body: "Abrí el portal para verla.",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `aviso-directo-${id}` : "aviso-directo",
    url: idValido ? `/avisos-directos/${id}` : "/avisos-directos",
  };
}

// Vacaciones: sin nombre, fechas ni estado, y sin id en la dirección (no hay
// pantalla por pedido).
export function armarContenidoPushVacaciones({ id, paraAdmin }: { id: number; paraAdmin: boolean }): ContenidoPushTarea {
  const idValido = Number.isSafeInteger(id) && id > 0;
  return {
    title: paraAdmin ? "Hay un pedido de vacaciones" : "Se actualizó tu pedido de vacaciones",
    body: "Abrí el portal para verlo.",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: idValido ? `vac-${paraAdmin ? "adm" : "usr"}-${id}` : "vac",
    url: paraAdmin ? "/admin/vacaciones" : "/mi-jornada/vacaciones",
  };
}

export function estadoSoportePush({
  userAgent,
  plataformaTactil,
  estaInstalada,
  tienePushManager,
  tieneClavePublica,
  permiso,
}: {
  userAgent: string;
  plataformaTactil: boolean;
  estaInstalada: boolean;
  tienePushManager: boolean;
  tieneClavePublica: boolean;
  permiso: PermisoNotificacion;
}): SoportePush {
  // En iPhone/iPad Safari oculta PushManager hasta que se instala el portal en
  // la pantalla de inicio: por eso ese caso se detecta antes que !tienePushManager.
  if (comoInstalar({ userAgent, plataformaTactil, estaInstalada, hayAvisoNativo: false }) === "ios") {
    return "instalar-primero-ios";
  }
  if (!tienePushManager) return "no-compatible";
  if (!tieneClavePublica) return "sin-clave";
  if (permiso === "denied") return "bloqueado";
  if (permiso === "granted") return "otorgado";
  return "disponible";
}

export function emparejarTareasCreadas(
  asignados: readonly string[],
  rpcData: unknown,
): Array<{ asignadoId: string; tareaId: number }> {
  if (!Array.isArray(rpcData) || rpcData.length !== asignados.length) return [];

  const pares: Array<{ asignadoId: string; tareaId: number }> = [];
  for (let i = 0; i < asignados.length; i++) {
    const crudo = rpcData[i];
    const valor =
      typeof crudo === "object" && crudo !== null && "id" in crudo
        ? (crudo as Record<string, unknown>).id
        : crudo;
    const tareaId = Number(valor);
    if (!Number.isSafeInteger(tareaId) || tareaId <= 0) return [];
    pares.push({ asignadoId: asignados[i], tareaId });
  }
  return pares;
}
