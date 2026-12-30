"use client";

import { useEffect } from "react";
// Solo para que el módulo se cargue en TODAS las páginas: así escucha
// `beforeinstallprompt` aunque el aviso salte antes de montar un botón.
import "./usar-instalacion";

// Registra el service worker (public/sw.js) para que el navegador ofrezca
// instalar el portal. Solo en producción: en desarrollo un worker viejo
// complica las pruebas.
export function RegistrarSw() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // A propósito sin aviso: si el navegador no deja registrarlo (modo
      // privado, política de la empresa), el portal funciona igual, solo que
      // sin la opción de instalarlo.
    });
  }, []);
  return null;
}
