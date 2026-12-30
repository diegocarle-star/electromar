// Cerrar los importadores de Coberturas especiales (lógica pura, sin "server-only":
// la usan las pruebas y los componentes). La base es la que manda: un lote que llega
// con la importación cerrada se rechaza entero (cob_importar_*); acá solo se decide
// qué mostrar.

export const IMPORTACIONES = ["pedidos", "padron"] as const;
export type Importacion = (typeof IMPORTACIONES)[number];

export type CierreImportacion = { cerradoPorNombre: string; cerradoEn: string };
export type Cierres = Record<Importacion, CierreImportacion | null>;

export const SIN_CIERRES: Cierres = { pedidos: null, padron: null };

export const esImportacion = (valor: unknown): valor is Importacion =>
  typeof valor === "string" && (IMPORTACIONES as readonly string[]).includes(valor);

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// Filas de cob_importacion_cierres → quién y cuándo de cada importación. Una fila
// con una importación conocida cuenta como cierre aunque le falte el resto (ante la
// duda se muestra cerrada); las filas de otra cosa se ignoran.
export function leerCierres(filas: unknown): Cierres {
  const cierres: Cierres = { pedidos: null, padron: null };
  if (!Array.isArray(filas)) return cierres;
  for (const fila of filas) {
    if (!esObjeto(fila) || !esImportacion(fila.cual)) continue;
    cierres[fila.cual] = {
      cerradoPorNombre: typeof fila.cerrado_por_nombre === "string" && fila.cerrado_por_nombre ? fila.cerrado_por_nombre : "Sin nombre",
      cerradoEn: typeof fila.cerrado_en === "string" ? fila.cerrado_en : "",
    };
  }
  return cierres;
}

// "Cerrar la importación" se ofrece solo si ya se importó algo y todavía no se cerró.
export const puedeCerrarImportacion = (hayDatosImportados: boolean, cierre: CierreImportacion | null): boolean =>
  hayDatosImportados && cierre === null;

// El enlace "Importar" (y el selector de archivo) se ofrecen solo con la importación abierta.
export const importacionAbierta = (cierre: CierreImportacion | null): boolean => cierre === null;
