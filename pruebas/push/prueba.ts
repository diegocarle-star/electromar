// Pruebas de las funciones puras de notificaciones push (sin navegador ni red).
import {
  armarContenidoPushHoraExtra,
  armarContenidoPushTarea,
  claveVapidABytes,
  emparejarTareasCreadas,
  esHostPublico,
  estadoSoportePush,
  validarSuscripcionPush,
} from "./validar";

let ok = 0;
let fallas = 0;
const check = (c: boolean, m: string) => {
  if (c) ok++;
  else {
    fallas++;
    console.log("FALLA " + m);
  }
};

const P256DH = "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A";
const AUTH = "tBHItJI5svbpez7KI4CCXg";

// --- esHostPublico y validarSuscripcionPush ---
check(esHostPublico("fcm.googleapis.com") === true, "acepta dominio público de FCM");
check(esHostPublico("web.push.apple.com") === true, "acepta dominio público de Apple");
check(esHostPublico("localhost") === false, "rechaza localhost");
check(esHostPublico("127.0.0.1") === false, "rechaza loopback IPv4");
check(esHostPublico("10.0.0.5") === false && esHostPublico("192.168.1.20") === false, "rechaza IPs privadas");
check(esHostPublico("172.16.0.1") === false && esHostPublico("172.31.255.1") === false, "rechaza rango 172.16-31");
check(esHostPublico("172.32.0.1") === true, "permite IP fuera del rango 172.16-31");
check(esHostPublico("[::1]") === false, "rechaza IPv6 literal");
check(esHostPublico("servidor.local") === false, "rechaza .local");

{
  const res = validarSuscripcionPush({
    endpoint: "  https://fcm.googleapis.com/fcm/send/abc-123  ",
    keys: { p256dh: P256DH, auth: AUTH },
  });
  check(res.ok && res.datos.endpoint === "https://fcm.googleapis.com/fcm/send/abc-123", "acepta formato PushSubscription.toJSON() y limpia espacios");
}
{
  const res = validarSuscripcionPush({
    endpoint: "https://updates.push.services.mozilla.com/wpush/v2/xyz",
    p256dh: P256DH,
    auth: AUTH,
  });
  check(res.ok && res.datos.auth === AUTH, "acepta formato plano {endpoint, p256dh, auth}");
}
check(!validarSuscripcionPush(null).ok, "rechaza entrada nula");
check(!validarSuscripcionPush({ endpoint: "http://fcm.googleapis.com/fcm/send/1", keys: { p256dh: P256DH, auth: AUTH } }).ok, "rechaza http://");
check(!validarSuscripcionPush({ endpoint: "https://127.0.0.1/push", keys: { p256dh: P256DH, auth: AUTH } }).ok, "rechaza host interno 127.0.0.1");
check(!validarSuscripcionPush({ endpoint: "https://fcm.googleapis.com/con espacios", keys: { p256dh: P256DH, auth: AUTH } }).ok, "rechaza espacios en endpoint");
check(!validarSuscripcionPush({ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: { p256dh: "corta", auth: AUTH } }).ok, "rechaza p256dh corta");
check(!validarSuscripcionPush({ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: { p256dh: P256DH, auth: "mal!" } }).ok, "rechaza auth inválida");

// --- claveVapidABytes ---
{
  const bytes = claveVapidABytes("SG9sYQ"); // "Hola" en base64url sin relleno
  check(
    bytes !== null &&
      bytes.length === 4 &&
      bytes[0] === 72 &&
      bytes[1] === 111 &&
      bytes[2] === 108 &&
      bytes[3] === 97,
    "decodifica base64url sin relleno a Uint8Array",
  );
  const p256 = claveVapidABytes(P256DH);
  check(p256 !== null && p256.length === 65 && p256[0] === 0x04, "decodifica una clave P-256 real de 65 bytes");
  check(claveVapidABytes("") === null && claveVapidABytes("a") === null && claveVapidABytes("hola*") === null, "rechaza claves VAPID vacías o mal formadas");
}

// --- armarContenidoPushTarea ---
{
  const c = armarContenidoPushTarea({ id: 42, titulo: "  Revisar   trámite\n1234  " });
  check(
    c.title === "Tenés una tarea nueva" &&
      c.body === "Revisar trámite 1234" &&
      c.icon === "/app/icono-192.png" &&
      c.url === "/tareas/42" &&
      c.tag === "tarea-42",
    "arma contenido limpio con enlace a /tareas/<id>",
  );
  const largo = armarContenidoPushTarea({ id: 7, titulo: "a".repeat(95) });
  check(largo.body.length === 80 && largo.body.endsWith("…"), "corta títulos largos a 80 caracteres con puntos suspensivos");
  const vacio = armarContenidoPushTarea({ id: 0, titulo: "   " });
  check(vacio.body === "Abrí el portal para verla." && vacio.url === "/tareas", "usa texto genérico y /tareas si faltan datos");
  const heAdm = armarContenidoPushHoraExtra({ id: 15, tipo: "nueva", detalle: "Mateo · 16/12 (2 h)", paraAdmin: true });
  check(heAdm.url === "/admin/horas-extra/15" && heAdm.title === "Nuevo pedido de horas extra", "armarContenidoPushHoraExtra para admin");
  const heUsr = armarContenidoPushHoraExtra({ id: 15, tipo: "aprobada", detalle: "Aprobado", paraAdmin: false });
  check(heUsr.url === "/mi-jornada/horas-extra/15" && heUsr.title === "Horas extra aprobadas", "armarContenidoPushHoraExtra para usuario");
}

// --- estadoSoportePush ---
const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

check(
  estadoSoportePush({
    userAgent: IPHONE_UA,
    plataformaTactil: true,
    estaInstalada: false,
    tienePushManager: false,
    tieneClavePublica: true,
    permiso: "default",
  }) === "instalar-primero-ios",
  "iPhone sin instalar pide instalar primero aunque PushManager esté oculto",
);
check(
  estadoSoportePush({
    userAgent: IPHONE_UA,
    plataformaTactil: true,
    estaInstalada: true,
    tienePushManager: true,
    tieneClavePublica: true,
    permiso: "default",
  }) === "disponible",
  "iPhone ya instalado como app con PushManager pasa a disponible",
);
check(
  estadoSoportePush({
    userAgent: CHROME_UA,
    plataformaTactil: false,
    estaInstalada: false,
    tienePushManager: false,
    tieneClavePublica: true,
    permiso: "default",
  }) === "no-compatible",
  "navegador sin PushManager da no-compatible",
);
check(
  estadoSoportePush({
    userAgent: CHROME_UA,
    plataformaTactil: false,
    estaInstalada: false,
    tienePushManager: true,
    tieneClavePublica: false,
    permiso: "default",
  }) === "sin-clave",
  "sin clave pública VAPID da sin-clave",
);
check(
  estadoSoportePush({
    userAgent: CHROME_UA,
    plataformaTactil: false,
    estaInstalada: false,
    tienePushManager: true,
    tieneClavePublica: true,
    permiso: "denied",
  }) === "bloqueado",
  "permiso denied da bloqueado",
);
check(
  estadoSoportePush({
    userAgent: CHROME_UA,
    plataformaTactil: false,
    estaInstalada: false,
    tienePushManager: true,
    tieneClavePublica: true,
    permiso: "granted",
  }) === "otorgado",
  "permiso granted da otorgado",
);

// --- emparejarTareasCreadas ---
{
  const pares = emparejarTareasCreadas(["u1", "u2"], [10, "11"]);
  check(pares.length === 2 && pares[0].asignadoId === "u1" && pares[0].tareaId === 10 && pares[1].tareaId === 11, "empareja ids directos");
  const objs = emparejarTareasCreadas(["u1"], [{ id: 99 }]);
  check(objs.length === 1 && objs[0].tareaId === 99, "empareja objetos {id}");
  check(emparejarTareasCreadas(["u1", "u2"], [10]).length === 0, "rechaza si no coincide la cantidad");
  check(emparejarTareasCreadas(["u1"], [0]).length === 0, "rechaza ids no positivos");
}

console.log(`${ok} pruebas OK, ${fallas} fallas`);
if (fallas > 0) process.exit(1);
