import type { MetadataRoute } from "next";

// Lo pide el navegador para ofrecer "Instalar" (celular y PC). Se sirve en
// /manifest.webmanifest, sin sesión (el proxy lo deja pasar).
// theme_color es el del encabezado del marco: blanco (ver DESIGN.md).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Portal empleados · Pensando Salud",
    short_name: "Portal",
    description: "Herramientas internas del equipo de Pensando Salud.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "es-AR",
    theme_color: "#ffffff",
    background_color: "#f7f7f9",
    icons: [
      { src: "/app/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app/icono-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
