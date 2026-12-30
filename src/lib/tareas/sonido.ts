"use client";

import { sonidoEstaSilenciado, valorParaGuardarSonido } from "./aviso";
import { CLAVE_SONIDO_AVISOS } from "./textos";

// Preferencia de sonido en este navegador y timbre corto con Web Audio API.
// Sin archivo de audio externo ni cambios en la CSP: los navegadores piden
// que la persona haya tocado o presionado una tecla antes de sonar. Si está
// bloqueado o el dispositivo está sin audio, falla en silencio sin romper nada.

let silenciadoMemoria: boolean | null = null;
const suscriptos = new Set<() => void>();

export function estaSonidoSilenciado(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sonidoEstaSilenciado(window.localStorage.getItem(CLAVE_SONIDO_AVISOS));
  } catch {
    return silenciadoMemoria ?? false;
  }
}

export function cambiarSonidoSilenciado(silenciado: boolean): void {
  silenciadoMemoria = silenciado;
  try {
    window.localStorage.setItem(CLAVE_SONIDO_AVISOS, valorParaGuardarSonido(silenciado));
  } catch {
    // En modo privado estricto alcanza con recordarlo en esta pestaña.
  }
  suscriptos.forEach((avisar) => avisar());
}

export function suscribirPreferenciaSonido(avisar: () => void): () => void {
  suscriptos.add(avisar);
  const siCambiaOtraPestana = (e: StorageEvent) => {
    if (e.key === null || e.key === CLAVE_SONIDO_AVISOS) avisar();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", siCambiaOtraPestana);
  }
  return () => {
    suscriptos.delete(avisar);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", siCambiaOtraPestana);
    }
  };
}

let contexto: AudioContext | null = null;

function obtenerContexto(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (contexto && contexto.state !== "closed") return contexto;
  try {
    const w = window as Window & { webkitAudioContext?: typeof AudioContext };
    const Ctor = window.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return null;
    contexto = new Ctor();
    return contexto;
  } catch {
    return null;
  }
}

// Los navegadores frenan el audio hasta el primer clic o tecla. Desbloqueamos
// el contexto en esa primera interacción y sacamos los listeners apenas corre.
export function prepararDesbloqueoSonido(): () => void {
  if (typeof window === "undefined") return () => {};
  let limpio = false;

  const limpiar = () => {
    if (limpio) return;
    limpio = true;
    window.removeEventListener("pointerdown", desbloquear);
    window.removeEventListener("keydown", desbloquear);
  };

  const desbloquear = () => {
    const c = obtenerContexto();
    if (!c) {
      limpiar();
      return;
    }
    if (c.state === "running") {
      limpiar();
      return;
    }
    void c
      .resume()
      .then(() => {
        if (c.state === "running") limpiar();
      })
      .catch(() => undefined);
  };

  window.addEventListener("pointerdown", desbloquear, { passive: true });
  window.addEventListener("keydown", desbloquear, { passive: true });
  return limpiar;
}

function tocarNotas(c: AudioContext): void {
  const t = c.currentTime;
  const notas: ReadonlyArray<{ hz: number; inicio: number; fin: number }> = [
    { hz: 587.33, inicio: 0, fin: 0.13 }, // Re5
    { hz: 880, inicio: 0.12, fin: 0.36 }, // La5
  ];

  for (const n of notas) {
    const osc = c.createOscillator();
    const gan = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(n.hz, t + n.inicio);

    gan.gain.setValueAtTime(0.0001, t + n.inicio);
    gan.gain.linearRampToValueAtTime(0.14, t + n.inicio + 0.012);
    gan.gain.exponentialRampToValueAtTime(0.0001, t + n.fin);

    osc.connect(gan);
    gan.connect(c.destination);
    osc.start(t + n.inicio);
    osc.stop(t + n.fin + 0.02);
  }
}

export function reproducirSonidoTareaNueva(): void {
  try {
    const c = obtenerContexto();
    if (!c) return;
    if (c.state === "running") {
      tocarNotas(c);
      return;
    }
    if (c.state === "suspended") {
      // No encolamos osciladores si el audio sigue bloqueado, para evitar que
      // suenen tarde en el próximo clic. Solo tocamos si resume enseguida.
      const inicio = Date.now();
      void c
        .resume()
        .then(() => {
          if (c.state === "running" && Date.now() - inicio < 300) {
            tocarNotas(c);
          }
        })
        .catch(() => undefined);
    }
  } catch {
    // Si el dispositivo o el navegador bloquean Web Audio, seguimos sin romper.
  }
}
