// Edge Function "avisos-coberturas": aviso push diario de Coberturas especiales.
//
// La llama pg_cron (supabase/cron/avisos-coberturas.sql) a las 8:00 de
// Argentina. Manda UN push a cada dispositivo de las personas activas con
// gestiona_coberturas: "Tenés N formularios de cronicidad vencidos o por
// vencer". Nunca manda nombres ni datos de salud; si N = 0 no manda nada; y no
// se repite el mismo día aunque el cron se dispare de más.
//
// Por qué corre acá y no en el portal: necesita la clave service_role para
// leer las suscripciones de todos, y esa clave vive SOLO dentro de Supabase.
//
// Quién puede llamarla: solo quien manda el secreto del cron en el header
// "x-aviso-secreto" (AVISOS_COBERTURAS_SECRETO, secreto de la función y de
// Vault). Sin secreto configurado, no abre para nadie.
//
// Logs: solo cantidades y códigos, nunca endpoints, nombres ni DNI.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendNotification } from "npm:web-push@4.0.0";
import {
  armarAvisoCoberturas,
  esSuscripcionVencida,
  fechaArgentina,
  HEADER_SECRETO,
  secretoCorrecto,
} from "../_shared/aviso-coberturas.ts";

type Suscripcion = { endpoint: string; p256dh: string; auth: string };

const TTL_SEGUNDOS = 12 * 60 * 60;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function leerVapid() {
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY")?.trim() ?? "";
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")?.trim() ?? "";
  const subject = Deno.env.get("VAPID_SUBJECT")?.trim() ?? "";
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "metodo_no_permitido" }, 405);

  if (!(await secretoCorrecto(req.headers.get(HEADER_SECRETO), Deno.env.get("AVISOS_COBERTURAS_SECRETO")))) {
    return json({ ok: false, error: "no_autorizado" }, 401);
  }

  const vapid = leerVapid();
  if (!vapid) {
    console.error("avisos-coberturas: faltan las claves VAPID");
    return json({ ok: false, error: "sin_configuracion" }, 500);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim() ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim() ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("avisos-coberturas: faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    return json({ ok: false, error: "sin_configuracion" }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const hoy = fechaArgentina(new Date());

  const { data: cantidad, error: errorConteo } = await admin.rpc("cob_avisos_contar", { p_hoy: hoy });
  if (errorConteo) {
    console.error("avisos-coberturas: cob_avisos_contar falló:", errorConteo.code ?? "sin código");
    return json({ ok: false, error: "error_base" }, 500);
  }
  if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad < 0) {
    console.error("avisos-coberturas: cob_avisos_contar devolvió un valor inesperado");
    return json({ ok: false, error: "error_base" }, 500);
  }

  const aviso = armarAvisoCoberturas(cantidad);
  if (!aviso) return json({ ok: true, fecha: hoy, cantidad: 0, enviados: 0 });

  // Se leen primero las suscripciones: si la lectura falla o no hay dispositivos
  // suscriptos, no se quema la reserva del día.
  const { data: filas, error: errorSubs } = await admin.rpc("cob_avisos_suscripciones");
  if (errorSubs) {
    console.error("avisos-coberturas: cob_avisos_suscripciones falló:", errorSubs.code ?? "sin código");
    return json({ ok: false, error: "error_base" }, 500);
  }
  const suscripciones = Array.isArray(filas) ? (filas as Suscripcion[]) : [];
  if (suscripciones.length === 0) {
    return json({ ok: true, fecha: hoy, cantidad, dispositivos: 0, enviados: 0 });
  }

  // Se reserva el día ANTES de mandar: si dos disparos llegan juntos, solo uno
  // manda. Si el envío falla a mitad, ese día no se reintenta (mejor que repetir).
  const { data: reservado, error: errorReserva } = await admin.rpc("cob_avisos_reservar_dia", {
    p_fecha: hoy,
    p_cantidad: cantidad,
  });
  if (errorReserva) {
    console.error("avisos-coberturas: cob_avisos_reservar_dia falló:", errorReserva.code ?? "sin código");
    return json({ ok: false, error: "error_base" }, 500);
  }
  if (reservado !== true) return json({ ok: true, fecha: hoy, cantidad, enviados: 0, ya_enviado: true });

  const payload = JSON.stringify(aviso);
  const resultados = await Promise.allSettled(
    suscripciones.map((s) =>
      sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        vapidDetails: vapid,
        TTL: TTL_SEGUNDOS,
      }),
    ),
  );

  let enviados = 0;
  let vencidas = 0;
  let fallidos = 0;
  for (let i = 0; i < resultados.length; i++) {
    const r = resultados[i];
    if (r.status === "fulfilled") {
      enviados++;
      continue;
    }
    const status = (r.reason as { statusCode?: unknown } | null)?.statusCode;
    if (esSuscripcionVencida(status)) {
      vencidas++;
      const { error } = await admin.rpc("cob_avisos_borrar_suscripcion", { p_endpoint: suscripciones[i].endpoint });
      if (error) console.error("avisos-coberturas: no se pudo borrar una suscripción vencida:", error.code ?? "sin código");
      continue;
    }
    fallidos++;
    console.error("avisos-coberturas: fallo de envío:", typeof status === "number" ? status : "sin código");
  }

  console.log(
    `avisos-coberturas: ${hoy} cantidad=${cantidad} dispositivos=${suscripciones.length} enviados=${enviados} vencidas=${vencidas} fallidos=${fallidos}`,
  );
  return json({ ok: true, fecha: hoy, cantidad, dispositivos: suscripciones.length, enviados, vencidas, fallidos });
});
