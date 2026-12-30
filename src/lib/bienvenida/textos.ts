// Textos del video de bienvenida (se muestra la primera vez que alguien abre
// el inicio en ese navegador). El video está en public/intro/; su proyecto
// de origen (Remotion) vive fuera del repo, en C:\dev\portal-video.

export const TEXTOS = {
  titulo: "Te damos la bienvenida al portal",
  empezar: "Empezar",
  cerrar: "Cerrar el video de bienvenida",
  volverAVer: "Lo podés volver a ver desde el menú de tu cuenta.",
  enMenu: "Video de bienvenida",
  // Lo mismo que dice el video, para lectores de pantalla y para quien no lo
  // puede reproducir (el video no tiene sonido: todo está en pantalla).
  transcripcion:
    "Portal de empleados de Pensando Salud. Las herramientas del equipo, en un solo lugar: antes estaban dispersas, ahora están todas acá. " +
    "Con el menú vas a cada sección; en el celular, tocá el botón de menú. En el inicio están tus herramientas, ordenadas por área. " +
    "La campana te muestra lo del día: novedades y cumpleaños. En Mis recibos están tus recibos de sueldo, y en Capacitaciones, videos con preguntas de repaso. " +
    "¿Necesitás ayuda? Escribile a Sistemas y te responden ahí mismo. Empezá por el inicio.",
} as const;

// Dónde se recuerda (en este navegador) que ya se vio. Decisión del 21/11/2026:
// por navegador y no por usuario, para no sumar una columna a la base.
export const CLAVE_VISTA = "portal.bienvenida.vista";
