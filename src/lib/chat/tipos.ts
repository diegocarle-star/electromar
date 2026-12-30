// Tipos del chat compartido. Sin "server-only": viajan del servidor al navegador.

export type TipoChat = "consulta" | "tarea" | "hora_extra" | "externa";

// Un adjunto ya guardado (foto o PDF; F4 de Baltazar). Se ve por /adjuntos/<id>.
export type AdjuntoChat = { id: string; nombre: string; mime: string; bytes: number };

// Un archivo ya subido a Storage desde el navegador, listo para mandar.
export type AdjuntoSubido = { ruta: string; nombre: string; mime: string };

// Un mensaje ya listo para dibujar: el servidor decide de qué lado va y qué
// nombre lleva (según quién mira); el navegador solo lo muestra.
export type MensajeChat = {
  id: number | string;
  texto: string;
  creadoEn: string;
  propio: boolean; // va a la derecha
  autor: string | null; // nombre arriba de la burbuja (null = no se muestra)
  autorClave: string; // para agrupar mensajes seguidos del mismo autor
  pendiente?: boolean; // mensaje optimista: todavía no lo confirmó el servidor
  adjunto?: AdjuntoChat; // foto o PDF (en uno pendiente, solo el nombre)
  subiendo?: boolean; // mensaje optimista con un archivo que todavía se está subiendo
};

export type ResultadoEnvio = { ok?: boolean; error?: string };

// Cómo se manda un mensaje. La pantalla le pasa su propia acción (la de
// Consultas o la de Tareas) ya con el id de la conversación.
export type EnviarMensaje = (texto: string, adjunto?: AdjuntoSubido) => Promise<ResultadoEnvio>;
