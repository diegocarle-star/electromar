// Lógica pura de la bandeja del médico: qué vista y qué página, y cómo se
// parten los resultados. Sin "server-only"; los datos llegan ya leídos.
import type { Bandeja, DetalleFormulario, VistaBandeja } from "./tipos";

export const TAMANO_PAGINA = 20;
export const RUTA_AUTORIZACIONES = "/autorizaciones";
const PAGINA_MAXIMA = 9999;

export const vistaDeParametro = (valor: unknown): VistaBandeja => (valor === "revisados" ? "revisados" : "pendientes");

// Un número de página entero y positivo; cualquier otra cosa es la primera.
export function paginaDeParametro(valor: unknown): number {
  if (typeof valor !== "string" || !/^[1-9]\d{0,3}$/.test(valor)) return 1;
  return Math.min(Number(valor), PAGINA_MAXIMA);
}

export type Paginacion = { pagina: number; paginas: number; desde: number; hayAnterior: boolean; haySiguiente: boolean };

export function paginacion(total: number, pagina: number, tamano = TAMANO_PAGINA): Paginacion {
  const paginas = Math.max(1, Math.ceil(total / tamano));
  const actual = Math.min(Math.max(1, pagina), paginas);
  return { pagina: actual, paginas, desde: (actual - 1) * tamano, hayAnterior: actual > 1, haySiguiente: actual < paginas };
}

// La dirección de una vista de la bandeja: sin parámetros si son los de siempre.
export function hrefBandeja(vista: VistaBandeja, pagina = 1, resultado?: string): string {
  const parametros = new URLSearchParams();
  if (vista !== "pendientes") parametros.set("vista", vista);
  if (pagina > 1) parametros.set("pagina", String(pagina));
  if (resultado) parametros.set("resultado", resultado);
  const texto = parametros.toString();
  return texto ? `${RUTA_AUTORIZACIONES}?${texto}` : RUTA_AUTORIZACIONES;
}

export const hrefDetalle = (id: number) => `${RUTA_AUTORIZACIONES}/${id}`;
export const esIdSolicitud = (texto: unknown): texto is string => typeof texto === "string" && /^[1-9]\d{0,15}$/.test(texto);

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// La bandeja tal como la devuelve la RPC, o null si no tiene la forma esperada.
export function leerBandeja(datos: unknown): Bandeja | null {
  if (!esObjeto(datos) || typeof datos.total !== "number" || !Array.isArray(datos.filas)) return null;
  return datos as unknown as Bandeja;
}

// El detalle tal como lo devuelve la RPC, o null si no tiene la forma esperada.
export function leerDetalle(datos: unknown): DetalleFormulario | null {
  if (!esObjeto(datos) || !esObjeto(datos.solicitud) || !esObjeto(datos.afiliado)) return null;
  if (!Array.isArray(datos.medicamentos) || datos.medicamentos.length === 0) return null;
  return { ...datos, archivos: Array.isArray(datos.archivos) ? datos.archivos : [] } as unknown as DetalleFormulario;
}
