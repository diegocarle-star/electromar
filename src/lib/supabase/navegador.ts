import { createBrowserClient } from "@supabase/ssr";

// Cliente de Supabase para el NAVEGADOR. Se usa solo para subir los PDF de
// recibos directo a Storage: así el archivo no pasa por el servidor del
// portal (las funciones de Vercel cortan los pedidos de más de 4,5 MB).
// Viaja con la sesión de quien está usando el portal: las políticas de
// Storage deciden si puede subir. Acá no hay ninguna clave secreta.
export function createClientNavegador() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
