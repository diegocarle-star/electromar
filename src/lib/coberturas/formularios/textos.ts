// Textos visibles de la autorización médica de formularios. Sin
// "server-only". Los códigos van en un mapa propio: se buscan por texto, así
// que ninguno puede estar contenido en otro (tampoco en los del padrón).
import { ERROR_GENERICO, ERRORES_COBERTURAS } from "../textos";
import type { ResultadoComparacion } from "./comparar";
import type { EstadoSolicitud } from "./tipos";

export const ESTADOS_SOLICITUD = ["pendiente", "autorizado", "rechazado", "cancelado"] as const satisfies readonly EstadoSolicitud[];
export const NOMBRE_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  pendiente: "Pendiente",
  autorizado: "Autorizado",
  rechazado: "Rechazado",
  cancelado: "Cancelado",
};

export const NOMBRE_RESULTADO_COMPARACION: Record<ResultadoComparacion, string> = {
  nuevo: "Nuevo",
  igual: "Sin cambios",
  cambia: "Cambia",
  sin_dosis_previa: "Ya la tomaba (sin dosis cargada)",
};

export const textoCambioDosis = (cambia: boolean) => (cambia ? "SI" : "NO");

// Lo que ve la persona por cada código de las RPC de formularios.
export const ERRORES_FORMULARIOS: Record<string, string> = {
  no_autorizado: "No tenés permiso para hacer esto.",
  datos_invalidos: "Faltan datos o hay alguno que no corresponde. Recargá la página y probá de nuevo.",
  // Enviar
  afiliado_no_encontrado: "No encontramos ese afiliado.",
  afiliado_dado_de_baja: "Ese afiliado está dado de baja: no se le puede cargar un formulario.",
  formulario_en_espera: "Este afiliado ya tiene un formulario esperando al médico. Si está mal, cancelalo y cargá otro.",
  medicamentos_requeridos: "Cargá al menos un medicamento.",
  demasiados_medicamentos: "Un formulario puede tener hasta 20 medicamentos.",
  generico_invalido: "Escribí el nombre genérico (de 2 a 100 caracteres, en una línea).",
  presentacion_requerida: "Escribí la presentación (hasta 90 caracteres, en una línea).",
  dosis_invalida: "Escribí la dosis diaria (hasta 80 caracteres, en una línea).",
  cambio_dosis_requerido: "Marcá si hay cambio de dosis: SI o NO.",
  posologia_invalida: "Escribí la posología (hasta 500 caracteres).",
  archivos_requeridos: "Adjuntá el formulario: una foto o un PDF.",
  demasiados_archivos: "Podés adjuntar hasta 5 archivos.",
  adjunto_invalido: "Ese archivo no cumple el formato permitido (JPG, PNG, WebP o PDF).",
  adjunto_no_encontrado: "No encontramos ese archivo subido. Volvé a adjuntarlo.",
  adjunto_usado: "Ese archivo ya se usó en un formulario. Volvé a adjuntarlo.",
  adjunto_grande: "El archivo pesa más de 4 MB.",
  // Cancelar, ver y decidir
  solicitud_no_encontrada: "No encontramos ese formulario.",
  solicitud_ya_resuelta: "Ese formulario ya se autorizó, se rechazó o se canceló. Recargá la página.",
  solicitud_propia: "Este formulario lo cargaste vos: lo tiene que decidir otra persona.",
  motivo_requerido: "Escribí el motivo del rechazo (al menos 3 caracteres).",
  motivo_invalido: "El motivo es muy largo (máximo 500 caracteres).",
  archivo_no_disponible: "Ese archivo no está disponible. Abrí de nuevo el formulario.",
  // Medicación autorizada (cob_guardar_medicacion)
  medicacion_autorizada: "Esta medicación la autorizó el médico: para cambiarla, cargá un formulario nuevo.",
};

// Códigos sumados después (15/12/2026 y 17/12/2026), en su propio mapa. Se buscan
// igual que los de arriba y tampoco puede haber uno contenido en otro.
export const ERRORES_FORMULARIOS_EXTRA: Record<string, string> = {
  medicamento_repetido: "Hay dos medicamentos iguales (mismo genérico, presentación, dosis y posología). Dejá uno solo.",
  dosis_valor_invalido: "Cargá la dosis diaria numérica (mayor a 0) o marcá «A demanda / sin dosis fija».",
  dosis_unidad_invalida: "Elegí la unidad de la dosis diaria (comprimidos, ml, UI, mg, mcg o unidades).",
  envase_valor_invalido: "Cargá cuánto trae cada envase (mayor a 0) y su unidad.",
  envase_unidad_invalida: "Elegí la unidad del envase (comprimidos, ml, UI, mg, mcg o unidades).",
  concentracion_invalida: "Si cargás concentración por unidad, indicá valor mayor a 0 y unidad (mg, mcg, g o UI/ml).",
};

const textoDelCodigo = (codigo: string): string | undefined =>
  ERRORES_FORMULARIOS[codigo] ?? ERRORES_FORMULARIOS_EXTRA[codigo] ?? ERRORES_COBERTURAS[codigo];

// El código que la base puso en el mensaje, si es uno conocido (propio o del padrón).
export function codigoErrorFormulario(mensaje: string): string | null {
  return (
    Object.keys(ERRORES_FORMULARIOS).find((c) => mensaje.includes(c)) ??
    Object.keys(ERRORES_FORMULARIOS_EXTRA).find((c) => mensaje.includes(c)) ??
    Object.keys(ERRORES_COBERTURAS).find((c) => mensaje.includes(c)) ??
    null
  );
}

// El texto para la persona (genérico si no es conocido: nunca el error crudo).
export function mensajeErrorFormulario(mensaje: string): string {
  const codigo = codigoErrorFormulario(mensaje);
  return (codigo && textoDelCodigo(codigo)) || ERROR_GENERICO;
}

// El texto de un código de formularios (propio o sumado después), o undefined.
export const textoErrorFormulario = (codigo: string): string | undefined =>
  ERRORES_FORMULARIOS[codigo] ?? ERRORES_FORMULARIOS_EXTRA[codigo];
