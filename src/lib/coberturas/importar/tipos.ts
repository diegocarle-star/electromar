// Tipos del importador del padrón de Coberturas especiales. Sin dependencias
// del navegador ni de la base: la lógica de esta carpeta es pura y se prueba
// en pruebas/coberturas con filas inventadas.
import type { ProgramaAfiliado } from "../validar";
import type { Condicion, Programa } from "../textos";

// Una hoja tal como la entrega SheetJS con sheet_to_json(hoja, { header: 1 }):
// un arreglo de filas, y cada fila un arreglo de celdas (texto o número).
export type HojaLeida = {
  nombre: string;
  filas: readonly (readonly unknown[])[];
  // Comentarios de celda por índice de fila y de columna de `filas` (solo el importador de pedidos).
  comentarios?: Readonly<Record<number, Readonly<Record<number, string>>>>;
};

// Qué es cada hoja del Excel: un programa, la auditoría de OSFOT o recupero SUR.
export type TipoHoja = Programa | "auditoria" | "sur";

export const TIPOS_PROBLEMA = [
  "hoja_desconocida",
  "encabezado_no_encontrado",
  "dni_invalido",
  "nombre_vacio",
  "codigo_confidencial_ausente",
  "codigo_dudoso",
  "nombre_distinto",
  "dni_repetido_en_hoja",
  "obra_social_vacia",
  "obra_social_desconocida",
  "condicion_desconocida",
  "fecha_ilegible",
  "fecha_futura",
  "fecha_posterior_al_corte",
  "fecha_dudosa",
  "porcentaje_ambiguo",
  "medicacion_larga",
  "texto_largo",
  "notas_recortadas",
] as const;
export type TipoProblema = (typeof TIPOS_PROBLEMA)[number];

// Bloqueante: la fila (u hoja) no se importa. Aviso: se importa igual, pero
// conviene mirarla.
export type Gravedad = "bloqueante" | "aviso";
export const GRAVEDAD: Record<TipoProblema, Gravedad> = {
  hoja_desconocida: "aviso",
  encabezado_no_encontrado: "bloqueante",
  dni_invalido: "bloqueante",
  nombre_vacio: "bloqueante",
  codigo_confidencial_ausente: "bloqueante",
  codigo_dudoso: "bloqueante",
  nombre_distinto: "aviso",
  dni_repetido_en_hoja: "aviso",
  obra_social_vacia: "aviso",
  obra_social_desconocida: "aviso",
  condicion_desconocida: "aviso",
  fecha_ilegible: "aviso",
  fecha_futura: "aviso",
  fecha_posterior_al_corte: "aviso",
  fecha_dudosa: "aviso",
  porcentaje_ambiguo: "aviso",
  medicacion_larga: "aviso",
  texto_largo: "aviso",
  notas_recortadas: "aviso",
};

// Un problema se ubica por hoja y número de fila del Excel (la fila 1 es el
// encabezado). Nunca lleva datos del afiliado: solo el tipo.
export type ProblemaFila = { hoja: string; fila: number; tipo: TipoProblema; gravedad: Gravedad };

export type MedicacionImportable = { descripcion: string; aplica_sur: boolean };

// Lo que recibe cada elemento del lote de cob_importar_padron (mismas claves).
export type AfiliadoImportable = {
  dni: string;
  cuil: string | null;
  apellido_nombre: string;
  es_confidencial: boolean;
  codigo_confidencial: string | null;
  condicion: Condicion | null;
  obra_social: string | null;
  plan: string | null;
  provincia: string | null;
  localidad: string | null;
  notas: string | null;
  // Fechas ISO (AAAA-MM-DD) de los formularios; el vigente es la más alta.
  formularios: string[];
  // "SI" sin fecha. Nunca es true si hay alguna fecha.
  formulario_sin_fecha: boolean;
  programas: ProgramaAfiliado[];
  medicaciones: MedicacionImportable[];
};

export type ResumenImportacion = {
  hojas: { nombre: string; filas: number }[];
  filasLeidas: number;
  afiliadosUnicos: number;
  unidosEntreHojas: number;
  porPrograma: Record<Programa, number>;
  // Solo códigos: el nombre de un confidencial nunca sale del archivo.
  codigosConfidenciales: string[];
  formularios: { conFecha: number; sinFecha: number; sinFormulario: number };
  medicaciones: number;
  problemasPorTipo: Partial<Record<TipoProblema, number>>;
};

export type ResultadoImportacion = {
  afiliados: AfiliadoImportable[];
  problemas: ProblemaFila[];
  resumen: ResumenImportacion;
};
