// Lógica pura del aviso diario de Coberturas especiales (Edge Function
// "avisos-coberturas"). Sin Deno, sin npm: ni red ni reloj; "ahora" y los
// secretos llegan como parámetros. Se prueba con Node en
// pruebas/coberturas/aviso-diario.prueba.ts.
//
// El push NUNCA lleva datos de salud ni nombres: solo cuántos formularios hay.

export const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";
export const URL_AVISO = "/coberturas/vencimientos";
export const TAG_AVISO = "coberturas-vencimientos";
// Un secreto más corto que esto se considera mal cargado: la función no abre.
export const LARGO_MINIMO_SECRETO = 32;

export type AvisoCoberturas = {
  title: string;
  body: string;
  tag: string;
  url: string;
};

// Día de Argentina (AAAA-MM-DD) para un instante. 02:59 UTC del 3 es el 2.
export function fechaArgentina(ahora: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA_ARGENTINA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}

// El contenido del push, o null si no hay que mandar nada (0 o un número raro).
export function armarAvisoCoberturas(cantidad: unknown): AvisoCoberturas | null {
  if (typeof cantidad !== "number" || !Number.isInteger(cantidad) || cantidad <= 0) return null;
  const body =
    cantidad === 1
      ? "Tenés 1 formulario de cronicidad vencido o por vencer"
      : `Tenés ${cantidad} formularios de cronicidad vencidos o por vencer`;
  return { title: "Coberturas especiales", body, tag: TAG_AVISO, url: URL_AVISO };
}

// El servicio de push dice que la suscripción ya no existe: se borra.
export function esSuscripcionVencida(status: unknown): boolean {
  return status === 404 || status === 410;
}

// Compara el secreto recibido con el esperado sin cortar en la primera
// diferencia (los dos llegan ya pasados por SHA-256, del mismo largo).
export function mismosBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diferencia = 0;
  for (let i = 0; i < a.length; i++) diferencia |= a[i] ^ b[i];
  return diferencia === 0;
}

export function secretoConfigurado(esperado: string | undefined | null): esperado is string {
  return typeof esperado === "string" && esperado.length >= LARGO_MINIMO_SECRETO;
}

async function sha256(texto: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
}

// ¿El secreto que mandó el cron (header HEADER_SECRETO) es el configurado?
// Se comparan los hashes: mismo largo siempre y sin cortar antes.
export const HEADER_SECRETO = "x-aviso-secreto";
export async function secretoCorrecto(recibido: string | null, esperado: string | undefined | null): Promise<boolean> {
  if (!secretoConfigurado(esperado) || !recibido) return false;
  return mismosBytes(await sha256(recibido), await sha256(esperado));
}
