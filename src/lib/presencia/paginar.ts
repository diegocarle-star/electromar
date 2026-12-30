// Lectura completa de una consulta paginada. Función pura (la página se pide
// por parámetro). PostgREST corta cada respuesta a 1000 filas: leer a medias
// haría guardar ausencias falsas, así que se sigue hasta que una página viene
// vacía (sirve aunque el tope del servidor sea menor que lo pedido) y, si se
// agota el límite de páginas, se falla en lugar de devolver datos incompletos.

export type RespuestaPagina = { data: unknown; error: unknown };

export const FILAS_POR_PAGINA = 1000;
export const MAXIMO_PAGINAS_LECTURA = 200;

export async function leerTodasLasFilas<T = Record<string, unknown>>(
  pedirPagina: (desde: number, hasta: number) => PromiseLike<RespuestaPagina>,
  codigo: string,
  opciones: { filasPorPagina?: number; maximoPaginas?: number } = {},
): Promise<T[]> {
  const filasPorPagina = opciones.filasPorPagina ?? FILAS_POR_PAGINA;
  const maximoPaginas = opciones.maximoPaginas ?? MAXIMO_PAGINAS_LECTURA;
  const todas: T[] = [];
  let desde = 0;
  for (let pagina = 0; pagina < maximoPaginas; pagina++) {
    const { data, error } = await pedirPagina(desde, desde + filasPorPagina - 1);
    if (error) throw Object.assign(new Error(codigo), { code: codigo });
    const filas = (Array.isArray(data) ? data : []) as T[];
    if (filas.length === 0) return todas;
    todas.push(...filas);
    desde += filas.length;
  }
  const incompleto = `${codigo}_incompleto`;
  throw Object.assign(new Error(incompleto), { code: incompleto });
}
