// Contratos puros del puerto LectorDocumentos e IA de Coberturas especiales
// (Etapa 3, Tarea 3.2). Sin dependencias de navegador ni servidor; usa imports relativos.
import type { MimeAdjunto } from "../adjuntos";
import type { EstadoCotizacion, TipoOferta } from "../estados";
import type { RecuperoSur } from "../textos";

export const MAX_ARCHIVOS_IA = 5;

export type ArchivoParaIa = {
  mime: MimeAdjunto;
  base64: string;
};

export type CatalogoDrogueriaIa = {
  id: number;
  nombre: string;
};

export type CatalogoDrogaIa = {
  id: number;
  nombre: string;
  presentacion: string | null;
  recuperoSur: RecuperoSur;
  permiteAlternativo: boolean;
};

export type ItemPedidoParaIa = {
  id: number;
  descripcion: string;
  cantidad: number;
  // Cantidad tal como figura en el Excel importado (presentación); manda sobre el número.
  cantidadTexto?: string | null;
};

export type AfiliadoParaIa = {
  id: number;
  dni: string;
  apellidoNombre: string;
  esConfidencial: boolean;
  codigoConfidencial: string | null;
};

export type MedicacionHabitualParaIa = {
  afiliadoId: number;
  drogaId: number | null;
  descripcion: string;
  cantidadMensual: number | null;
};

export type EntradaCotizacionIa = {
  textoMail?: string | null;
  archivo?: ArchivoParaIa | null;
  archivos?: readonly ArchivoParaIa[] | null;
  itemsPedido?: readonly ItemPedidoParaIa[];
  drogueriasCatalogo?: readonly CatalogoDrogueriaIa[];
};

export type EntradaRecetaIa = {
  archivo?: ArchivoParaIa | null;
  archivos?: readonly ArchivoParaIa[] | null;
  textoAclaracion?: string | null;
  hoy: string;
  afiliados?: readonly AfiliadoParaIa[];
  drogasCatalogo?: readonly CatalogoDrogaIa[];
  medicacionHabitual?: readonly MedicacionHabitualParaIa[];
};

export type EntradaSugerenciaSurIa = {
  droga: string;
  presentacion?: string | null;
  diagnostico?: string | null;
  drogasCatalogo?: readonly CatalogoDrogaIa[];
};

export type DesgloseExtraidoIa = {
  itemId: number;
  importe: number;
};

export type CotizacionExtraidaIa = {
  drogueriaTexto: string | null;
  drogueriaId: number | null;
  drogueriaNombre: string | null;
  estado: EstadoCotizacion;
  tipoOferta: TipoOferta;
  importe: number | null;
  desglose: DesgloseExtraidoIa[];
  plazoEntrega: string | null;
  plazoPago: string | null;
  observaciones: string | null;
};

export type ResultadoCotizacionIa = {
  cotizaciones: CotizacionExtraidaIa[];
  avisos: string[];
};

export type ItemRecetaExtraidoIa = {
  descripcion: string;
  drogaId: number | null;
  drogaNombre: string | null;
  cantidad: number;
  dosisTexto: string | null;
  laboratorio: string | null;
  aplicaSur: boolean;
};

export type ResultadoRecetaIa = {
  dniDetectado: string | null;
  nombreDetectado: string | null;
  afiliadoSugeridoId: number | null;
  afiliadoEsConfidencial: boolean;
  afiliadoCodigo: string | null;
  fechaPrescripcion: string | null;
  diagnostico: string | null;
  items: ItemRecetaExtraidoIa[];
  difiereHabitual: boolean;
  alertasHabitual: string[];
  avisos: string[];
};

export type ResultadoSugerenciaSurIa = {
  drogaId: number | null;
  drogaNormalizada: string;
  presentacionNormalizada: string | null;
  diagnosticoNormalizado: string | null;
  recuperoSur: RecuperoSur;
  fundamento: string | null;
  avisos: string[];
};

export const CODIGOS_ERROR_IA = [
  "ia_no_configurada",
  "ia_entrada_invalida",
  "ia_archivo_invalido",
  "ia_limite_cuota",
  "ia_timeout",
  "ia_respuesta_invalida",
  "ia_error_proveedor",
] as const;

export type CodigoErrorIa = (typeof CODIGOS_ERROR_IA)[number];

export type ResultadoIa<T> = { ok: true; datos: T } | { ok: false; codigo: CodigoErrorIa };

export interface LectorDocumentos {
  leerCotizacion(entrada: EntradaCotizacionIa): Promise<ResultadoIa<ResultadoCotizacionIa>>;
  leerReceta(entrada: EntradaRecetaIa): Promise<ResultadoIa<ResultadoRecetaIa>>;
  sugerirSurYNormalizar(entrada: EntradaSugerenciaSurIa): Promise<ResultadoIa<ResultadoSugerenciaSurIa>>;
}
