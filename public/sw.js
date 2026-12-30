// Service worker del portal. Sirve para instalarlo como app, mostrar
// "No hay conexión" si se cae internet y mostrar notificaciones push de tareas
// y el aviso diario de Coberturas especiales.
//
// REGLA: NO guarda en caché ninguna página, API ni dato. El portal tiene
// recibos de sueldo y datos personales: nada de eso puede quedar guardado en
// el equipo ni mostrarse a otra persona que use el mismo navegador. Lo único
// que se cachea es la pantalla estática "/sin-conexion.html".
// Cambiá la versión cada vez que cambies este archivo o sin-conexion.html.
const CACHE = "portal-sin-conexion-v9";
const PAGINA_SIN_CONEXION = "/sin-conexion.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(PAGINA_SIN_CONEXION))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nombres) => Promise.all(nombres.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // Solo navegaciones. Todo lo demás (APIs, PDF, datos) lo resuelve el
  // navegador como siempre: sin respondWith no se intercepta nada.
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(PAGINA_SIN_CONEXION).then((r) => r ?? Response.error())),
  );
});

self.addEventListener("push", (event) => {
  let datos = {};
  try {
    datos = event.data ? event.data.json() : {};
  } catch {
    datos = {};
  }

  const titulo = typeof datos.title === "string" && datos.title ? datos.title : "Tenés una tarea nueva";
  const cuerpo = typeof datos.body === "string" && datos.body ? datos.body : "Abrí el portal para verla.";
  const tag = typeof datos.tag === "string" && datos.tag ? datos.tag : "tarea-nueva";
  const urlCruda = typeof datos.url === "string" ? datos.url : "/tareas";
  // Solo destinos conocidos: tareas, vencimientos de Coberturas (aviso diario y resultado de
  // formularios), la bandeja del médico, Horas extra, Inasistencias, Avisos
  // directos y Vacaciones.
  const url =
    urlCruda === "/tareas" ||
    urlCruda.startsWith("/tareas/") ||
    urlCruda === "/coberturas/vencimientos" ||
    urlCruda === "/autorizaciones" ||
    urlCruda === "/mi-jornada/horas-extra" ||
    urlCruda.startsWith("/mi-jornada/horas-extra/") ||
    urlCruda === "/admin/horas-extra" ||
    urlCruda.startsWith("/admin/horas-extra/") ||
    urlCruda === "/mi-jornada/inasistencias" ||
    urlCruda.startsWith("/mi-jornada/inasistencias/") ||
    urlCruda === "/admin/inasistencias" ||
    urlCruda.startsWith("/admin/inasistencias/") ||
    urlCruda === "/avisos-directos" ||
    urlCruda.startsWith("/avisos-directos/") ||
    urlCruda === "/mi-jornada/vacaciones" ||
    urlCruda === "/admin/vacaciones"
      ? urlCruda
      : "/tareas";

  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: cuerpo,
      icon: "/app/icono-192.png",
      badge: "/app/icono-192.png",
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rutaCruda =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/tareas";
  const ruta = rutaCruda.startsWith("/") && !rutaCruda.startsWith("//") ? rutaCruda : "/tareas";
  const destino = new URL(ruta, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((ventanas) => {
      for (const ventana of ventanas) {
        if ("focus" in ventana && ventana.url.startsWith(self.location.origin)) {
          if ("navigate" in ventana && typeof ventana.navigate === "function") {
            return ventana
              .navigate(destino)
              .then((v) => (v ? v.focus() : ventana.focus()))
              .catch(() => ventana.focus());
          }
          return ventana.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destino);
      }
      return undefined;
    }),
  );
});
