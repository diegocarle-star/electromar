// Los empleados entran con un nombre de usuario (ej. "laura"), no con un mail.
// Supabase Auth necesita un mail, así que por dentro usamos uno ficticio:
// laura -> laura@portal.interno. Ese dominio no existe: nunca se envía nada.
export const DOMINIO_INTERNO = "portal.interno";

export const RE_USUARIO = /^[a-z0-9][a-z0-9._-]{2,29}$/;

export function usuarioAEmail(usuario: string) {
  const limpio = usuario.trim().toLowerCase();
  return limpio.includes("@") ? limpio : `${limpio}@${DOMINIO_INTERNO}`;
}
