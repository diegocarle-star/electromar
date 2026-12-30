import { createClient } from "@/lib/supabase/server";

// POST /presencia/cerrar — cierre rápido en `pagehide` cuando es la ÚLTIMA
// pestaña (fetch keepalive / sendBeacon; el cliente no sigue redirects).
//
//   - Sesión de cookies verificada con `auth.getClaims()` (nunca `getSession`).
//   - `presencia_cerrar()` a nombre propio; perfil_id sale de auth.uid().
//   - Siempre 204 No Content; sin redirects; sin PII; sin logs.
export async function POST() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!error && claims?.sub) {
      await supabase.rpc("presencia_cerrar");
    }
  } catch {
    // El cierre rápido es best-effort; si no se pudo, vence por hueco >120 s.
  }

  return new Response(null, { status: 204 });
}
