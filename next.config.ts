import type { NextConfig } from "next";

const enDesarrollo = process.env.NODE_ENV === "development";

// El navegador habla con Supabase para subir los PDF de recibos y, por
// Realtime, para recibir el "timbre" de la mensajería (src/lib/chat/timbre.ts).
// Sale de la URL pública del proyecto.
function urlSupabase(): URL | null {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  } catch {
    return null;
  }
}

function origenSupabase(): string {
  return urlSupabase()?.origin ?? "";
}

// Realtime va por WebSocket: connect-src 'self' <https://...> no lo cubre.
// https:// pasa a wss:// (producción) y http://localhost:<puerto> a
// ws://localhost:<puerto> (Supabase local); el host y el puerto son los mismos.
function origenRealtime(): string {
  const url = urlSupabase();
  if (!url) return "";
  return `${url.protocol === "https:" ? "wss:" : "ws:"}//${url.host}`;
}

// Content-Security-Policy (auditoría del 19/11, M-04): qué puede cargar y a
// dónde puede conectarse cada página. Sin nonce, como "Without Nonces" de
// node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md:
// por eso los scripts propios en línea de Next siguen permitidos. Lo que
// corta: scripts de otros sitios, conexiones a otros servidores (por
// ejemplo, para mandar afuera la sesión) y que otra web meta el portal en
// un iframe.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${enDesarrollo ? " 'unsafe-eval'" : ""}`,
  // `style-src 'unsafe-inline'` ya está habilitado: Leaflet inyecta estilos
  // inline. No hace falta cambiarlo para el mapa.
  "style-src 'self' 'unsafe-inline'",
  // `img-src` + tiles de OpenStreetMap (mapa de Presencia; tiles en
  // `https://tile.openstreetmap.org/{z}/{x}/{y}.png`; atribución OSM).
  "img-src 'self' blob: data: https://tile.openstreetmap.org",
  "font-src 'self'",
  // ws: solo en desarrollo, para que next dev recargue la página.
  `connect-src 'self' ${origenSupabase()} ${origenRealtime()}${enDesarrollo ? " ws:" : ""}`.replace(/\s+/g, " ").trim(),
  // Los videos de las capacitaciones (src/components/capacitaciones/video.tsx).
  "frame-src https://www.youtube-nocookie.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // En desarrollo no: el Supabase local va por http.
  ...(enDesarrollo ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const nextConfig: NextConfig = {
  // Cache Components viene activado en la plantilla, pero obliga a envolver
  // en <Suspense> todo lo que lee la sesión. Para un portal chico, con datos
  // distintos por usuario, es más simple y seguro que cada página se arme
  // en el servidor en cada pedido (nada de caché compartida entre usuarios).
  experimental: {
    serverActions: {
      // Hasta 25 MB para importar manualmente el .zip mensual de Alfa Beta;
      // los adjuntos de recetas y formularios mantienen su límite de 4 MB en código.
      bodySizeLimit: "25mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Privacidad: el modo desarrollo imprime en la terminal el nombre y los
  // ARGUMENTOS de cada Server Function. Con la bandeja de pedidos eso sería el
  // texto buscado (nombres, DNI, medicación): se apaga para que nada de eso
  // llegue a ningún log.
  logging: { serverFunctions: false },
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Todas menos el PDF de un recibo, los adjuntos de los chats (F4) y los de
        // Coberturas (/coberturas/adjuntos/<id> y /coberturas/formularios/archivos/<id>), los certificados de inasistencias (/inasistencias/archivos/<id> y /inasistencias/archivos/permiso/<id>), los archivos de los avisos directos (/avisos-directos/archivos/<id>) y los manuales
        // de las capacitaciones (/manuales/<nombre>.pdf): el visor de PDF del navegador no
        // corre scripts del portal, y una CSP ahí puede dejarlo en blanco. Las
        // imágenes adjuntas llevan su propia CSP estricta en cada route handler.
        source: "/:path((?!recibos/[^/]+/pdf$|adjuntos/[^/]+$|coberturas/adjuntos/[^/]+$|coberturas/formularios/archivos/[^/]+$|inasistencias/archivos/[^/]+$|inasistencias/archivos/permiso/[^/]+$|avisos-directos/archivos/[^/]+$|manuales/[^/]+\\.pdf$).*)",
        headers: [{ key: "Content-Security-Policy", value: csp }],
      },
      {
        // El service worker nunca se cachea: así una versión nueva llega
        // enseguida. La CSP de arriba (default-src 'self') ya permite el
        // worker y el manifiesto, que son del mismo origen.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // Web Worker liviano para el reloj de latidos de Presencia en segundo plano.
        source: "/presencia-reloj.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          // No permitir que otra web meta el portal dentro de un iframe
          // (lo mismo que frame-ancestors, para navegadores viejos).
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
