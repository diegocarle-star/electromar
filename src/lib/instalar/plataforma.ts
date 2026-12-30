// Decide cómo se puede instalar el portal en este dispositivo. Función pura
// (sin tocar window) para poder probarla con distintos navegadores.

export type ComoInstalar = "nativo" | "ios" | "safari-mac" | "nada";

export type EntradaInstalar = {
  userAgent: string;
  plataformaTactil: boolean;
  estaInstalada: boolean;
  hayAvisoNativo: boolean;
};

const IOS = /iPhone|iPad|iPod/;
const MAC = "Macintosh";
const SAFARI = "Safari/";
const VERSION = "Version/";
// Otros navegadores de Mac que dicen "Safari/" en el user agent.
const OTROS_NAVEGADORES = /Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//;

export function comoInstalar({
  userAgent,
  plataformaTactil,
  estaInstalada,
  hayAvisoNativo,
}: EntradaInstalar): ComoInstalar {
  if (estaInstalada) return "nada";
  if (hayAvisoNativo) return "nativo";
  if (IOS.test(userAgent)) return "ios"; // incluye Chrome/Firefox/Edge de iOS (CriOS, FxiOS, EdgiOS)
  const esMac = userAgent.includes(MAC);
  // Desde iPadOS 13 el iPad se presenta como Mac; lo delata la pantalla táctil.
  if (esMac && plataformaTactil) return "ios";
  const esSafariDeMac =
    esMac && userAgent.includes(SAFARI) && userAgent.includes(VERSION) && !OTROS_NAVEGADORES.test(userAgent);
  return esSafariDeMac ? "safari-mac" : "nada";
}
