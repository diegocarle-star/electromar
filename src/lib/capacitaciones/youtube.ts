// Funciones sin dependencias (sirven en el servidor, en el navegador y en las pruebas).

const RE_ID = /^[A-Za-z0-9_-]{11}$/;
const DOMINIOS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"];

// Saca el identificador del video (11 caracteres) de un link de YouTube.
// Acepta los formatos que da el botón "Compartir" y la barra de direcciones:
//   https://youtu.be/ID            https://www.youtube.com/watch?v=ID
//   https://www.youtube.com/embed/ID    /shorts/ID    /live/ID
// Devuelve null si no es un link de YouTube: así en la base nunca se guarda
// un link a otro sitio, y en la página solo se puede incrustar YouTube.
export function extraerVideoId(texto: string): string | null {
  const limpio = texto.trim();
  if (RE_ID.test(limpio)) return limpio;

  let url: URL;
  try {
    url = new URL(limpio);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;

  let id: string | null = null;
  if (url.hostname === "youtu.be") {
    id = url.pathname.split("/")[1] ?? null;
  } else if (DOMINIOS.includes(url.hostname)) {
    const partes = url.pathname.split("/").filter(Boolean);
    if (partes[0] === "watch") id = url.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(partes[0] ?? "")) id = partes[1] ?? null;
  }
  return id && RE_ID.test(id) ? id : null;
}

// Dirección para incrustar el video. Se usa el dominio "nocookie" de YouTube,
// que no deja cookies de seguimiento hasta que la persona le da play.
export const urlIncrustada = (videoId: string) =>
  `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;

export const urlEnYoutube = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;
