"use client";

import { useSyncExternalStore } from "react";
import { borrarSuscripcionPush, guardarSuscripcionPush } from "@/app/(portal)/cuenta/push-acciones";
import { TEXTOS_PUSH } from "@/lib/push/textos";
import { claveVapidABytes, estadoSoportePush, type SoportePush } from "@/lib/push/validar";

const CLAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

export type EstadoPush = {
  montado: boolean;
  soporte: SoportePush;
  suscripto: boolean;
  ocupado: boolean;
  error: string | null;
};

const VISTA_SERVIDOR: EstadoPush = {
  montado: false,
  soporte: "no-compatible",
  suscripto: false,
  ocupado: false,
  error: null,
};

let estado: EstadoPush = VISTA_SERVIDOR;
let iniciado = false;
const suscriptos = new Set<() => void>();

function cambiar(nuevo: EstadoPush) {
  estado = nuevo;
  suscriptos.forEach((avisar) => avisar());
}

function estaEnModoApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

async function refrescarEstado(): Promise<void> {
  if (typeof window === "undefined") return;

  const tienePushManager =
    "PushManager" in window && "Notification" in window && "serviceWorker" in navigator;
  const permiso = tienePushManager ? Notification.permission : "default";
  const soporte = estadoSoportePush({
    userAgent: navigator.userAgent,
    plataformaTactil: navigator.maxTouchPoints > 1,
    estaInstalada: estaEnModoApp(),
    tienePushManager,
    tieneClavePublica: CLAVE_PUBLICA.length > 0,
    permiso,
  });

  let suscripto = false;
  if (soporte === "otorgado") {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      suscripto = sub !== null && sub !== undefined;
    } catch {
      suscripto = false;
    }
  }

  cambiar({ ...estado, montado: true, soporte, suscripto });
}

function suscribir(avisar: () => void): () => void {
  suscriptos.add(avisar);

  if (!iniciado && typeof window !== "undefined") {
    iniciado = true;
    void refrescarEstado();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void refrescarEstado();
    });
  }

  return () => {
    suscriptos.delete(avisar);
  };
}

async function activar(): Promise<void> {
  if (estado.ocupado || typeof window === "undefined") return;
  const appKey = claveVapidABytes(CLAVE_PUBLICA);
  if (!appKey || !("Notification" in window) || !("serviceWorker" in navigator)) {
    cambiar({ ...estado, error: TEXTOS_PUSH.errorActivar });
    return;
  }

  cambiar({ ...estado, ocupado: true, error: null });
  try {
    const permiso = await Notification.requestPermission();
    if (permiso !== "granted") {
      cambiar({ ...estado, ocupado: false, error: null });
      await refrescarEstado();
      return;
    }

    let reg = await navigator.serviceWorker.getRegistration("/");
    if (!reg) {
      reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    }
    await navigator.serviceWorker.ready;

    const existente = await reg.pushManager.getSubscription();
    const sub =
      existente ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appKey,
      }));

    const res = await guardarSuscripcionPush(sub.toJSON());
    if (res.error) {
      if (!existente) await sub.unsubscribe().catch(() => undefined);
      cambiar({ ...estado, ocupado: false, error: res.error });
      await refrescarEstado();
      return;
    }

    cambiar({ ...estado, ocupado: false, error: null, suscripto: true, soporte: "otorgado" });
    await refrescarEstado();
  } catch {
    cambiar({ ...estado, ocupado: false, error: TEXTOS_PUSH.errorActivar });
    await refrescarEstado();
  }
}

async function desactivar(): Promise<void> {
  if (estado.ocupado || typeof window === "undefined") return;
  cambiar({ ...estado, ocupado: true, error: null });

  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      const res = await borrarSuscripcionPush(sub.endpoint);
      if (res.error) {
        cambiar({ ...estado, ocupado: false, error: res.error });
        return;
      }
      await sub.unsubscribe();
    }
    cambiar({ ...estado, ocupado: false, error: null, suscripto: false });
    await refrescarEstado();
  } catch {
    cambiar({ ...estado, ocupado: false, error: TEXTOS_PUSH.errorDesactivar });
    await refrescarEstado();
  }
}

export function usePush() {
  const vista = useSyncExternalStore(suscribir, () => estado, () => VISTA_SERVIDOR);
  return { ...vista, activar, desactivar };
}
