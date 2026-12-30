// Textos de la pantalla del importador, todos juntos (voseo). Sin "server-only":
// los usa el componente del navegador. Los códigos de error de la base que ya
// existen en ERRORES_COBERTURAS (textos.ts) se reutilizan; acá van los propios.
import { ERRORES_CIERRE } from "../cierres-textos";
import { ERRORES_COBERTURAS } from "../textos";
import type { Gravedad, TipoProblema } from "./tipos";

export const NOMBRE_PROBLEMA: Record<TipoProblema, string> = {
  hoja_desconocida: "Hoja que no conocemos (se saltea)",
  encabezado_no_encontrado: "No se encontró la columna DNI (se saltea la hoja)",
  dni_invalido: "DNI inválido o vacío (no se importa)",
  nombre_vacio: "Sin apellido y nombre (no se importa)",
  codigo_confidencial_ausente: "Confidencial sin código (no se importa)",
  codigo_dudoso: "El código del confidencial no parece un código (no se importa; corregí el Excel)",
  nombre_distinto: "Otro nombre para el mismo DNI (queda el primero)",
  dni_repetido_en_hoja: "El mismo DNI dos veces en la hoja",
  obra_social_vacia: "Sin obra social",
  obra_social_desconocida: "Obra social que no conocemos (queda en notas)",
  condicion_desconocida: "Titular o adherente que no se entiende",
  fecha_ilegible: "Fecha del formulario ilegible (queda sin fecha)",
  fecha_futura: "Fecha del formulario futura (queda sin fecha)",
  fecha_posterior_al_corte: "Fecha del formulario posterior al 15/12/2026 (queda sin fecha: desde ahí lo autoriza el médico)",
  fecha_dudosa: "Año del formulario dudoso, muy viejo o muy lejano (queda sin fecha)",
  porcentaje_ambiguo: "Varios porcentajes en 70/40 (queda en notas)",
  medicacion_larga: "Medicación de más de 200 caracteres (se corta; completa en notas)",
  texto_largo: "Texto más largo que el máximo (se corta)",
  notas_recortadas: "Notas más largas que el máximo (se recortan)",
};

export const NOMBRE_GRAVEDAD: Record<Gravedad, string> = { bloqueante: "No se importa", aviso: "Se importa, revisalo" };

// Códigos que devuelve cob_importar_padron y no están en ERRORES_COBERTURAS.
export const ERRORES_IMPORTACION: Record<string, string> = {
  lote_invalido: "El lote de afiliados no es válido. Volvé a elegir el archivo.",
  lote_muy_grande: "El lote tiene demasiados afiliados. Volvé a elegir el archivo.",
  error_interno: "No se pudo cargar (error inesperado).",
  importacion_cerrada: ERRORES_CIERRE.importacion_cerrada,
};

export const textoDeCodigo = (codigo: string): string =>
  ERRORES_COBERTURAS[codigo] ?? ERRORES_IMPORTACION[codigo] ?? ERRORES_IMPORTACION.error_interno;

export const TEXTOS_IMPORTAR = {
  titulo: "Importar el padrón",
  bajada: "Cargá el Excel del padrón de coberturas especiales. Antes de importar vas a ver un resumen para confirmar.",
  avisoPrivacidad:
    "El archivo se lee en tu navegador y no se guarda en ningún lado: solo se envían a la base los datos ya ordenados. Importar dos veces el mismo archivo no duplica nada.",
  archivo: "Archivo del padrón (.xlsx)",
  leyendo: "Leyendo el archivo…",
  errorArchivo: "No se pudo leer el archivo. Revisá que sea un Excel (.xlsx) del padrón.",
  errorTamano: "El archivo es demasiado grande (máximo 10 MB).",
  errorFormato: "Elegí un archivo .xlsx.",
  errorVacio: "El archivo no tiene ningún afiliado para importar.",

  // Vista previa
  resumenTitulo: "Esto es lo que vamos a importar",
  filasLeidas: "Filas leídas",
  afiliadosUnicos: "Afiliados únicos",
  unidosEntreHojas: "Afiliados que estaban en más de una hoja (se unieron)",
  medicaciones: "Líneas de medicación",
  porHoja: "Filas por hoja",
  porPrograma: "Afiliados por programa",
  confidenciales: "Confidenciales detectados (se muestran solo con su código)",
  confidencialesAyuda: "Revisá que sean códigos y no apellidos: la última palabra del nombre en la hoja HIV se toma como código.",
  sinConfidenciales: "No se detectó ningún confidencial.",
  formularios: "Formulario de cronicidad",
  conFecha: "Con fecha",
  sinFecha: "Dice “SI” pero sin fecha",
  sinFormulario: "Sin formulario",
  problemasTitulo: "Filas con problemas",
  sinProblemas: "No hay filas con problemas.",
  fechasCerradas:
    "Desde el 01/01/2027 el Excel ya no carga fechas de formularios. Los que no estén en el sistema quedan como presentados sin fecha: cargá el formulario en la ficha para que lo autorice el médico.",
  problemasBloqueantes: (n: number) => (n === 1 ? "1 fila no se va a importar." : `${n} filas no se van a importar.`),
  columnaHoja: "Hoja",
  columnaFila: "Fila",
  columnaProblema: "Qué pasa",
  columnaGravedad: "Qué se hace",
  hojaGeneral: "(hoja)",
  masProblemas: (n: number) => `Y ${n} más que no se muestran.`,
  importar: (n: number) => (n === 1 ? "Importar 1 afiliado" : `Importar ${n} afiliados`),
  elegirOtro: "Elegir otro archivo",

  // Importando y resultado
  importando: (hecho: number, total: number) => `Importando… lote ${hecho} de ${total}`,
  resultadoTitulo: "Importación terminada",
  resultadoParcial: "La importación se cortó. Lo que ya se cargó quedó guardado: volvé a importar el mismo archivo para completar el resto.",
  creados: "Afiliados creados",
  actualizados: "Afiliados actualizados",
  sinCambios: "Sin cambios (ya estaban)",
  conProblemas: "Con problemas (no se cargaron)",
  notasOmitidas: "Líneas de notas que no entraron",
  codigosTitulo: "Por qué no se cargaron",
  irAlPadron: "Ir al padrón",
  importarOtro: "Importar otro archivo",
  errorLote: "No se pudo enviar un lote. Probá de nuevo en un rato.",
} as const;
