// Textos del chat compartido (Consultas y Tareas), todos juntos para poder
// cambiarlos fácil. Sin "server-only": los usan componentes del navegador.

export const TEXTOS_CHAT = {
  mensajes: "Mensajes",
  vos: "Vos",
  visto: "Visto",
  enviando: "Enviando…",
  etiquetaMensaje: "Tu mensaje",
  enviar: "Enviar",
  atajo: "Enter envía; Shift + Enter hace un salto de línea.",
  hayNuevos: "Mensajes nuevos",
  // Adjuntos (F4 de Baltazar)
  adjuntar: "Adjuntar una foto o un PDF",
  quitarAdjunto: "Quitar el adjunto",
  subiendo: "Subiendo…",
  ayudaAdjunto: "Fotos (JPG, PNG o WebP) o PDF de hasta 4 MB. No mandes datos de afiliados.",
  verAdjunto: (nombre: string) => `Abrir ${nombre}`,
} as const;

// Los errores que se detectan en el navegador antes de enviar. Los de la
// base (demasiados mensajes, etc.) los traduce cada pantalla.
export const ERRORES_CHAT = {
  texto_vacio: "Escribí un mensaje antes de enviar.",
  texto_largo: "El mensaje es muy largo: el máximo es 2000 caracteres.",
  envio_fallido: "No se pudo enviar. Probá de nuevo en un rato.",
  subida_fallida: "No se pudo subir el archivo. Revisá la conexión y probá de nuevo.",
} as const;

// Errores de la base al mandar un adjunto (enviar_mensaje_*).
export const ERRORES_ADJUNTO: Record<string, string> = {
  adjunto_invalido: "Ese archivo no se puede adjuntar acá. Probá subirlo de nuevo.",
  adjunto_no_encontrado: "No encontramos el archivo subido. Probá adjuntarlo de nuevo.",
  adjunto_usado: "Ese archivo ya se mandó. Adjuntalo de nuevo si querés mandarlo otra vez.",
  adjunto_grande: "El archivo pesa más de 4 MB.",
};
