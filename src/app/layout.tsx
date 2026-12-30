import type { Metadata, Viewport } from "next";
import "@fontsource-variable/instrument-sans";
import "./globals.css";
import { RegistrarSw } from "@/components/instalar/registrar-sw";

export const metadata: Metadata = {
  title: {
    // "Portal empleados" es el nombre provisorio (decisión 4 del rediseño).
    default: "Portal empleados · Pensando Salud",
    template: "%s · Portal empleados",
  },
  description: "Herramientas internas del equipo de Pensando Salud.",
  // Es un portal interno: que no aparezca en buscadores.
  robots: { index: false, follow: false },
  // iPhone/iPad: al "Agregar a inicio" se abre como app, con este nombre.
  appleWebApp: { capable: true, title: "Portal", statusBarStyle: "default" },
};

// Mismo color que theme_color del manifiesto (src/app/manifest.ts): el del
// encabezado, blanco. Con statusBarStyle "default" el contenido no queda
// debajo de la muesca del iPhone, así que no hace falta viewport-fit ni safe-area.
export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR">
      <body className="min-h-dvh">
        {children}
        <RegistrarSw />
      </body>
    </html>
  );
}
