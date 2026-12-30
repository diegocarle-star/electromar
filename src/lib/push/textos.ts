// Textos visibles de las notificaciones push (portal cerrado).
// Sin "server-only": los usan también los componentes del navegador y las pruebas.

export const TEXTOS_PUSH = {
  franjaTitulo: "Activá las notificaciones para enterarte de tus tareas",
  franjaBajada: "Te llega un aviso con sonido al celular o la compu aunque tengas el portal cerrado.",
  explicacionPermiso: "Vas a ver un cartel del navegador: elegí Permitir.",
  botonActivar: "Activar notificaciones",
  activando: "Activando…",
  botonDesactivar: "Desactivar notificaciones",
  desactivando: "Desactivando…",
  ahoraNo: "Ahora no",
  ahoraNoAria: "Ahora no: no mostrar este aviso por un tiempo",

  cuentaSubtitulo: "Notificaciones con el portal cerrado",
  cuentaBajada: "Recibí un aviso del sistema en este dispositivo cuando te asignen una tarea nueva.",
  estadoActivas: "Activadas en este dispositivo.",
  estadoSinClave: "Todavía no están habilitadas en este entorno.",
  estadoNoCompatible: "Este navegador no admite notificaciones del portal.",

  iosInstalarPrimeroTitulo: "Primero instalá el portal",
  iosInstalarPrimeroDetalle:
    "En iPhone y iPad las notificaciones funcionan solo abriendo el portal desde el ícono instalado en la pantalla de inicio (iOS 16.4 o más nuevo).",

  bloqueadasTitulo: "Las notificaciones están bloqueadas en este navegador",
  bloqueadasPasos: [
    "En la compu o Android: tocá el ícono del candado (o de ajustes) en la barra de direcciones y elegí «Permitir» en Notificaciones.",
    "En iPhone: abrí Ajustes del teléfono → Notificaciones → Portal y activá «Permitir notificaciones» y «Sonidos».",
    "Después recargá esta página.",
  ],

  errorDatos: "Los datos de la suscripción no son válidos.",
  errorActivar: "No se pudieron activar las notificaciones. Probá de nuevo en un rato.",
  errorDesactivar: "No se pudieron desactivar las notificaciones. Probá de nuevo en un rato.",

  notificacionTitulo: "Tenés una tarea nueva",
  notificacionCuerpoGenerico: "Abrí el portal para verla.",
} as const;

// En este navegador se recuerda hasta cuándo no mostrar la franja del inicio.
export const CLAVE_POSPONER_PUSH = "portal:push:posponer-hasta";
export const DIAS_POSPONER_PUSH = 30;
