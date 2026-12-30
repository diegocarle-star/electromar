import "server-only";

import { sendNotification } from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { armarAvisoFormulario, type TipoAvisoFormulario } from "../coberturas/formularios/avisos";
import {
  armarContenidoPushAvisoDirecto,
  armarContenidoPushHoraExtra,
  armarContenidoPushInasistencia,
  armarContenidoPushPermiso,
  armarContenidoPushTarea,
  armarContenidoPushVacaciones,
  type TipoPushHoraExtra,
} from "./validar";

type FilaSuscripcion = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

type ConfigVapid = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

function leerConfigVapid(): ConfigVapid | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = process.env.VAPID_SUBJECT?.trim() ?? "";
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

function esErrorDeSuscripcionVencida(error: unknown): boolean {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return status === 404 || status === 410;
}

// Envía notificaciones push al crear tareas. Si faltan claves, falla un envío o
// vence una suscripción, nunca frena la operación ni loguea datos personales.
// Un admin pide las suscripciones con suscripciones_de y puede borrar las
// vencidas; quien asigna sin ser admin usa suscripciones_de_tarea (solo la
// tarea que acaba de crear) y no borra nada: esa función de la base es de admins.
export async function enviarPushTareasNuevas(
  supabase: SupabaseClient,
  tareas: ReadonlyArray<{ asignadoId: string; tareaId: number }>,
  titulo: string,
  esAdmin = true,
): Promise<void> {
  const vapid = leerConfigVapid();
  if (!vapid || tareas.length === 0) return;

  for (const { asignadoId, tareaId } of tareas) {
    const { data, error } = esAdmin
      ? await supabase.rpc("suscripciones_de", { p_perfil: asignadoId })
      : await supabase.rpc("suscripciones_de_tarea", { p_tarea_id: tareaId });
    if (error) {
      console.error(`push: ${esAdmin ? "suscripciones_de" : "suscripciones_de_tarea"} falló:`, error.code ?? "sin código");
      continue;
    }

    const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
    if (suscripciones.length === 0) continue;

    const payload = JSON.stringify(armarContenidoPushTarea({ id: tareaId, titulo }));

    const resultados = await Promise.allSettled(
      suscripciones.map((sub) =>
        sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { vapidDetails: vapid, TTL: 86_400 },
        ),
      ),
    );

    for (let i = 0; i < resultados.length; i++) {
      const r = resultados[i];
      if (r.status === "fulfilled") continue;

      if (esAdmin && esErrorDeSuscripcionVencida(r.reason)) {
        try {
          await supabase.rpc("borrar_suscripcion_vencida", {
            p_endpoint: suscripciones[i].endpoint,
          });
        } catch {
          console.error("push: no se pudo borrar una suscripción vencida");
        }
        continue;
      }

      const status = (r.reason as { statusCode?: unknown } | null)?.statusCode;
      console.error("push: fallo de envío:", typeof status === "number" ? status : "sin código");
    }
  }
}

// Avisa de un formulario del médico (Coberturas especiales): al enviarlo, a los
// médicos; al decidirlo, a quien lo cargó. Quién recibe lo decide la base
// (cob_formulario_suscripciones, solo para quien acaba de enviar o decidir esa
// solicitud). El aviso no lleva nombres, diagnóstico ni medicación. Si faltan
// claves o algo falla, nunca frena la acción ni loguea datos personales; una
// suscripción vencida (404 o 410) simplemente se ignora: las viejas ya las
// limpia el envío de tareas y el aviso diario.
export async function enviarPushFormulario(
  supabase: SupabaseClient,
  solicitudId: number,
  tipo: TipoAvisoFormulario,
): Promise<void> {
  const vapid = leerConfigVapid();
  if (!vapid) return;

  const { data, error } = await supabase.rpc("cob_formulario_suscripciones", { p_solicitud_id: solicitudId });
  if (error) {
    console.error("push: cob_formulario_suscripciones falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;

  await enviarSinBorrar(suscripciones, JSON.stringify(armarAvisoFormulario(tipo)), vapid);
}

// Envía sin borrar nada: quien actúa puede no ser admin. Una suscripción
// vencida (404 o 410) se ignora en silencio.
async function enviarSinBorrar(suscripciones: FilaSuscripcion[], payload: string, vapid: ConfigVapid): Promise<void> {
  const resultados = await Promise.allSettled(
    suscripciones.map((sub) =>
      sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { vapidDetails: vapid, TTL: 86_400 }),
    ),
  );
  for (const r of resultados) {
    if (r.status === "fulfilled" || esErrorDeSuscripcionVencida(r.reason)) continue;
    const status = (r.reason as { statusCode?: unknown } | null)?.statusCode;
    console.error("push: fallo de envío:", typeof status === "number" ? status : "sin código");
  }
}

async function enviarPushLista(
  supabase: SupabaseClient,
  suscripciones: FilaSuscripcion[],
  payload: string,
  puedeBorrarVencidas: boolean,
): Promise<void> {
  const vapid = leerConfigVapid();
  if (!vapid || suscripciones.length === 0) return;

  const resultados = await Promise.allSettled(
    suscripciones.map((sub) =>
      sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { vapidDetails: vapid, TTL: 86_400 },
      ),
    ),
  );

  for (let i = 0; i < resultados.length; i++) {
    const r = resultados[i];
    if (r.status === "fulfilled") continue;
    if (puedeBorrarVencidas && esErrorDeSuscripcionVencida(r.reason)) {
      try {
        await supabase.rpc("borrar_suscripcion_vencida", { p_endpoint: suscripciones[i].endpoint });
      } catch {
        console.error("push: no se pudo borrar una suscripción vencida");
      }
      continue;
    }
    const status = (r.reason as { statusCode?: unknown } | null)?.statusCode;
    console.error("push: fallo de envío:", typeof status === "number" ? status : "sin código");
  }
}

// Avisa por Web Push a los admins activos cuando un usuario pide o rinde horas extra.
export async function enviarPushHoraExtraAAdmins(
  supabase: SupabaseClient,
  datos: { id: number; tipo: Extract<TipoPushHoraExtra, "nueva" | "rendida">; detalle: string; esAdminAutor: boolean },
): Promise<void> {
  if (!leerConfigVapid()) return;
  const { data, error } = await supabase.rpc("suscripciones_admins");
  if (error) {
    console.error("push: suscripciones_admins falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  const payload = JSON.stringify(
    armarContenidoPushHoraExtra({ id: datos.id, tipo: datos.tipo, detalle: datos.detalle, paraAdmin: true }),
  );
  await enviarPushLista(supabase, suscripciones, payload, datos.esAdminAutor);
}

// Avisa por Web Push al dueño del pedido cuando un admin aprueba, rechaza, reabre o anula.
export async function enviarPushHoraExtraAUsuario(
  supabase: SupabaseClient,
  perfilId: string,
  datos: { id: number; tipo: Extract<TipoPushHoraExtra, "aprobada" | "rechazada" | "reabierta" | "anulada">; detalle: string },
): Promise<void> {
  if (!leerConfigVapid()) return;
  const { data, error } = await supabase.rpc("suscripciones_de", { p_perfil: perfilId });
  if (error) {
    console.error("push: suscripciones_de falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  const payload = JSON.stringify(
    armarContenidoPushHoraExtra({ id: datos.id, tipo: datos.tipo, detalle: datos.detalle, paraAdmin: false }),
  );
  await enviarPushLista(supabase, suscripciones, payload, true);
}

// Avisa de una inasistencia. paraAdmin: quien actuó es el dueño y avisa a los
// admins; si no, actuó un admin y avisa al dueño. El texto es genérico (datos
// de salud). inasistencia_suscripciones acota los destinatarios a quien acaba
// de actuar; si el que envía no es admin, no puede borrar suscripciones vencidas.
export async function enviarPushInasistencia(supabase: SupabaseClient, id: number, paraAdmin: boolean): Promise<void> {
  if (!leerConfigVapid()) return;
  const { data, error } = await supabase.rpc("inasistencia_suscripciones", { p_id: id });
  if (error) {
    console.error("push: inasistencia_suscripciones falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  const payload = JSON.stringify(armarContenidoPushInasistencia({ id, paraAdmin }));
  await enviarPushLista(supabase, suscripciones, payload, !paraAdmin);
}

// Avisa de un permiso por horas, con las mismas reglas que las inasistencias.
export async function enviarPushPermiso(supabase: SupabaseClient, id: number, paraAdmin: boolean): Promise<void> {
  if (!leerConfigVapid()) return;
  const { data, error } = await supabase.rpc("permiso_horas_suscripciones", { p_id: id });
  if (error) {
    console.error("push: permiso_horas_suscripciones falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  const payload = JSON.stringify(armarContenidoPushPermiso({ id, paraAdmin }));
  await enviarPushLista(supabase, suscripciones, payload, !paraAdmin);
}

// Avisa a la otra parte de un aviso directo. A quién lo acota
// aviso_directo_suscripciones (solo quien acaba de actuar); el texto es genérico.
export async function enviarPushAvisoDirecto(supabase: SupabaseClient, id: number): Promise<void> {
  const vapid = leerConfigVapid();
  if (!vapid) return;
  const { data, error } = await supabase.rpc("aviso_directo_suscripciones", { p_id: id });
  if (error) {
    console.error("push: aviso_directo_suscripciones falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  await enviarSinBorrar(suscripciones, JSON.stringify(armarContenidoPushAvisoDirecto({ id })), vapid);
}

// Avisa de un pedido de vacaciones. paraAdmin: quien actuó es el dueño y avisa a
// los admins; si no, actuó un admin y avisa al dueño. vacaciones_suscripciones
// acota los destinatarios a quien acaba de actuar.
export async function enviarPushVacaciones(supabase: SupabaseClient, id: number, paraAdmin: boolean): Promise<void> {
  if (!leerConfigVapid()) return;
  const { data, error } = await supabase.rpc("vacaciones_suscripciones", { p_id: id });
  if (error) {
    console.error("push: vacaciones_suscripciones falló:", error.code ?? "sin código");
    return;
  }
  const suscripciones = Array.isArray(data) ? (data as FilaSuscripcion[]) : [];
  if (suscripciones.length === 0) return;
  const payload = JSON.stringify(armarContenidoPushVacaciones({ id, paraAdmin }));
  await enviarPushLista(supabase, suscripciones, payload, !paraAdmin);
}
