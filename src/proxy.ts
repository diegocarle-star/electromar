import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// El "proxy" (antes "middleware") corre en el servidor ANTES de cada página.
// Acá se renueva la sesión y se bloquea el acceso a quien no inició sesión.
export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    // Todo menos archivos estáticos, imágenes y videos (el de bienvenida se
    // pide por partes al reproducirlo: no hace falta renovar la sesión en cada una),
    // y lo que el navegador pide SIN sesión para instalar el portal: el
    // manifiesto, el service worker y la pantalla "sin conexión" (no tienen
    // datos de nadie).
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|sw\\.js$|presencia-reloj\\.js$|sin-conexion\\.html$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?|mp4)$).*)",
  ],
};
