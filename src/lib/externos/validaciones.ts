// Validaciones puras de Consultas a externos. Sin acceso a la base ni al DOM.

export const LARGO_ASUNTO_MIN = 3;
export const LARGO_ASUNTO_MAX = 120;
export const LARGO_MENSAJE_MIN = 1;
export const LARGO_MENSAJE_MAX = 2000;
export const LARGO_EXPEDIENTE_MIN = 3;
export const LARGO_EXPEDIENTE_MAX = 120;
export const LARGO_RESUMEN_MIN = 20;
export const LARGO_RESUMEN_MAX = 4000;
export const LARGO_MOTIVO_MIN = 3;
export const LARGO_MOTIVO_MAX = 500;
export const LARGO_EXTERNO_MIN = 2;
export const LARGO_EXTERNO_MAX = 80;

export const limpiarTexto = (texto: string): string => texto.replace(/^\s+|\s+$/g, "");

export const largo = (texto: string): number => [...texto].length;

export function normalizarNombreExterno(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export type ResultadoTexto = { valor: string; error?: undefined } | { error: string; valor?: undefined };

function validarUnaLinea(
  texto: string,
  min: number,
  max: number,
  mensajeError: string,
): ResultadoTexto {
  const limpio = limpiarTexto(texto);
  const n = largo(limpio);
  if (n < min || n > max || /[\r\n]/.test(limpio)) {
    return { error: mensajeError };
  }
  return { valor: limpio };
}

export function validarAsunto(asunto: string): ResultadoTexto {
  return validarUnaLinea(
    asunto,
    LARGO_ASUNTO_MIN,
    LARGO_ASUNTO_MAX,
    "El asunto debe tener entre 3 y 120 caracteres en una sola línea.",
  );
}

export function validarMensajeExterno(texto: string, conAdjunto: boolean): ResultadoTexto {
  const limpio = limpiarTexto(texto);
  const n = largo(limpio);
  if (!conAdjunto && n < LARGO_MENSAJE_MIN) {
    return { error: "Escribí un mensaje antes de enviar." };
  }
  if (n > LARGO_MENSAJE_MAX) {
    return { error: "El mensaje no puede superar los 2000 caracteres." };
  }
  return { valor: limpio };
}

export function validarNombreExpediente(nombre: string): ResultadoTexto {
  return validarUnaLinea(
    nombre,
    LARGO_EXPEDIENTE_MIN,
    LARGO_EXPEDIENTE_MAX,
    "El nombre del expediente debe tener entre 3 y 120 caracteres en una sola línea.",
  );
}

export function validarResumenExpediente(resumen: string): ResultadoTexto {
  const limpio = limpiarTexto(resumen);
  const n = largo(limpio);
  if (n < LARGO_RESUMEN_MIN || n > LARGO_RESUMEN_MAX) {
    return { error: "El resumen debe tener entre 20 y 4000 caracteres." };
  }
  return { valor: limpio };
}

export function validarMotivoReapertura(motivo: string): ResultadoTexto {
  const limpio = limpiarTexto(motivo);
  const n = largo(limpio);
  if (n < LARGO_MOTIVO_MIN || n > LARGO_MOTIVO_MAX) {
    return { error: "El motivo de reapertura debe tener entre 3 y 500 caracteres." };
  }
  return { valor: limpio };
}

export function validarNombreExterno(nombre: string): ResultadoTexto {
  const colapsado = nombre.replace(/\s+/g, " ").trim();
  const n = largo(colapsado);
  if (n < LARGO_EXTERNO_MIN || n > LARGO_EXTERNO_MAX || /[\r\n]/.test(nombre)) {
    return { error: "El nombre de la organización debe tener entre 2 y 80 caracteres en una línea." };
  }
  return { valor: colapsado };
}
