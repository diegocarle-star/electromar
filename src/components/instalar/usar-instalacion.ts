"use client";

import { useSyncExternalStore } from "react";
import { comoInstalar, type ComoInstalar } from "@/lib/instalar/plataforma";

// `beforeinstallprompt` puede dispararse ANTES de que React hidrate la
// página. Por eso este módulo escucha apenas se carga en el navegador y
// guarda el evento; los componentes se suscriben después.

// Chrome/Edge no lo tipan en lib.dom.
type AvisoInstalacion = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Estado = { aviso: AvisoInstalacion | null; instalada: boolean };

let estado: Estado = { aviso: null, instalada: false };
const suscriptos = new Set<() => void>();

function cambiar(nuevo: Estado) {
  estado = nuevo; // objeto nuevo: useSyncExternalStore compara por identidad
  suscriptos.forEach((avisar) => avisar());
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // sin esto el navegador muestra su mini-barra y no podemos usar el nuestro
    cambiar({ ...estado, aviso: e as AvisoInstalacion });
  });
  window.addEventListener("appinstalled", () => cambiar({ aviso: null, instalada: true }));
}

function suscribir(avisar: () => void) {
  suscriptos.add(avisar);
  return () => {
    suscriptos.delete(avisar);
  };
}

function estaEnModoApp(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

function dispositivoTactil(): boolean {
  return navigator.maxTouchPoints > 1;
}

type Vista = { como: ComoInstalar; montado: boolean };

// Se calcula una vez por cambio de estado: useSyncExternalStore pide que la
// misma entrada devuelva el mismo objeto.
let ultimoEstado: Estado | null = null;
let ultimaVista: Vista = { como: "nada", montado: false };

function instantanea(): Vista {
  if (ultimoEstado === estado) return ultimaVista;
  ultimoEstado = estado;
  ultimaVista = {
    montado: true,
    como: comoInstalar({
      userAgent: navigator.userAgent,
      plataformaTactil: dispositivoTactil(),
      estaInstalada: estado.instalada || estaEnModoApp(),
      hayAvisoNativo: estado.aviso !== null,
    }),
  };
  return ultimaVista;
}

// En el servidor y en la primera pintura del cliente la vista es esta (vacía):
// así no hay diferencias de hidratación.
const VISTA_SERVIDOR: Vista = { como: "nada", montado: false };

export function useInstalacion(): {
  como: ComoInstalar;
  montado: boolean;
  instalar: () => Promise<void>;
} {
  const vista = useSyncExternalStore(suscribir, instantanea, () => VISTA_SERVIDOR);
  return { ...vista, instalar };
}

async function instalar() {
  const aviso = estado.aviso;
  if (!aviso) return;
  // Solo se puede usar una vez: se descarta se acepte o no.
  cambiar({ ...estado, aviso: null });
  await aviso.prompt();
  const { outcome } = await aviso.userChoice;
  if (outcome === "accepted") cambiar({ aviso: null, instalada: true });
}
