export type RegionArancel = "AMBA" | "CORDOBA" | "MENDOZA";

export type TipoOrigenArancel = "excel" | "pdf" | "docx" | "manual";

export type VigenciaResumen = {
  id: number;
  periodo: string; // "YYYY-MM"
  tipoOrigen: TipoOrigenArancel;
  archivoOrigen: string;
  esArrastrePrevioSep: boolean;
  revisionManual: boolean;
  notas: string | null;
  cantidadItems: number;
  cantidadSinCodigo: number;
};

export type ConvenioResumen = {
  id: number;
  nombre: string;
  region: RegionArancel;
  origenDriveCarpeta: string | null;
  alertas: string[];
  notas: string | null;
  vigencias: VigenciaResumen[];
};

export type ItemArancel = {
  id: number;
  convenio_id: number;
  convenio_nombre: string;
  region: RegionArancel;
  periodo: string; // "YYYY-MM"
  es_arrastre: boolean;
  tipo_origen: TipoOrigenArancel;
  archivo_origen: string;
  revision_manual: boolean;
  solapa: string;
  codigo: string | null;
  sin_codigo: boolean;
  codigo_secundario: string | null;
  descripcion: string;
  importe: number | null;
  valor_texto: string | null;
  unidad: string | null;
  detalle_extra: string | null;
};

export type VigenciaAplicada = {
  id: number;
  periodo: string;
  tipo_origen: TipoOrigenArancel;
  archivo_origen: string;
  es_arrastre: boolean;
  revision_manual: boolean;
  notas: string | null;
  cantidad_items: number;
};

export type ResultadoBusquedaAranceles = {
  total: number;
  pagina: number;
  por_pagina: number;
  es_arrastre: boolean;
  vigencias_aplicadas: VigenciaAplicada[];
  vigencias_disponibles: string[];
  items: ItemArancel[];
};

export type PendienteBp = {
  region: string;
  nombre: string;
  carpeta_drive?: string;
  archivos_bienestar?: string[];
  archivos_pensando?: string[];
};

export type SinArancelItem = {
  region: string;
  nombre: string;
  archivos_en_carpeta?: number;
};

export type ExcluidoItem = {
  region: string;
  nombre: string;
  motivo: string;
};

export type LoteArancelesResumen = {
  id: number;
  archivoNombre: string;
  fechaCorte: string; // "YYYY-MM-DD"
  resumen: Record<string, unknown>;
  pendientes: PendienteBp[];
  sinAranceles: SinArancelItem[];
  excluidos: ExcluidoItem[];
  importadoPorNombre: string;
  importadoEn: string;
};

// Formato del JSON generado por extraer_aranceles.py
export type ItemImportacionJson = {
  solapa?: string;
  codigo?: string | null;
  sin_codigo?: boolean;
  codigo_secundario?: string | null;
  descripcion: string;
  importe?: number | null;
  valor_texto?: string | null;
  unidad?: string | null;
  detalle_extra?: string | null;
};

export type VigenciaImportacionJson = {
  periodo: string;
  archivo_origen: string;
  ruta_drive?: string | null;
  tipo_origen: TipoOrigenArancel;
  es_arrastre_previo_sep?: boolean;
  revision_manual?: boolean;
  notas?: string | null;
  items: ItemImportacionJson[];
};

export type ConvenioImportacionJson = {
  nombre: string;
  region: RegionArancel;
  origen_drive_carpeta?: string | null;
  alertas?: string[];
  notas?: string | null;
  vigencias: VigenciaImportacionJson[];
};

export type PayloadImportacionAranceles = {
  metadata: {
    fecha_corte: string;
    convenios_cargados?: number;
    vigencias_totales?: number;
    items_totales?: number;
    items_sin_codigo?: number;
    [k: string]: unknown;
  };
  convenios: ConvenioImportacionJson[];
  pendientes_bienestar_pensando?: PendienteBp[];
  sin_aranceles?: SinArancelItem[];
  excluidos?: ExcluidoItem[];
};
