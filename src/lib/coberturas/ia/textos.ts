// Textos visibles y errores propios de la asistencia con IA (Etapa 3). En voseo.
import type { CodigoErrorIa } from "./tipos";

export const ERRORES_IA: Record<CodigoErrorIa, string> = {
  ia_no_configurada: "La lectura con IA no está configurada todavía en este entorno (falta GEMINI_API_KEY).",
  ia_entrada_invalida: "Pegá el texto o cargá un archivo antes de pedir la lectura con IA.",
  ia_archivo_invalido: "Alguno de los archivos no tiene un formato permitido para IA (JPG, PNG, WebP o PDF de hasta 4 MB; máximo 5 archivos por lectura).",
  ia_limite_cuota: "El servicio de IA alcanzó el límite temporal de consultas. Probá en un minuto o cargalo a mano.",
  ia_timeout: "El servicio de IA tardó demasiado en responder. Podés reintentar o cargar los datos a mano.",
  ia_respuesta_invalida: "La IA devolvió una respuesta incompleta o difícil de leer. Cargalo a mano o probá con otro archivo.",
  ia_error_proveedor: "No se pudo consultar al servicio de IA en este momento.",
};

export const TEXTOS_IA = {
  leerCotizacionBtn: "Leer cotización con IA",
  leerRecetaBtn: "Leer receta con IA",
  sugerirSurBtn: "Sugerir SUR y normalizar",
  procesando: "Analizando documentos con IA…",
  noConfiguradaAviso: "Asistencia IA desactivada hasta configurar GEMINI_API_KEY en el servidor.",
  cotizacionPrecargada: "Precargamos los datos detectados en el presupuesto. Revisalos antes de guardar.",
  recetaPrecargada: "Precargamos los datos leídos de la receta. Revisá afiliado, cantidades y SUR antes de confirmar.",
  surSugerido: "Sugerencia aplicada al formulario. Confirmá antes de guardar.",
  alertaDifiereHabitual: "Atención: la medicación detectada difiere de la medicación habitual del afiliado.",
  avisoFechaFutura: "La fecha detectada en la receta es futura (posterior a hoy) y se omitió.",
  avisoSinOfertasValidas: "No encontramos importes claros en la cotización leída.",
} as const;
