// Lógica de las pantallas de Avisos directos, separada de React para poder
// probarla. Sin "server-only": la usan el navegador y el servidor.
import { ERROR_GENERICO_AVISOS_DIRECTOS, ERRORES_AVISOS_DIRECTOS as E, TEXTOS_AVISOS_DIRECTOS as T } from "./textos";
import type { ArchivoRpc, AvisoDetalle, FiltrosAvisos, ResumenTipo } from "./tipos";

export const textoCampana = (n: number): string =>
  n === 1 ? "Tenés 1 aviso directo por atender" : `Tenés ${n} avisos directos por atender`;

// El id de /avisos-directos/<id>. null si está mal formado.
export function idDeRuta(texto: string): number | null {
  const id = /^[1-9]\d*$/.test(texto) ? Number(texto) : NaN;
  return Number.isSafeInteger(id) ? id : null;
}

// --- Archivos: lo ya subido guarda su ArchivoRpc y no se vuelve a subir ---
export type ArchivoConSubida<T> = { clave: string; elegido: T; rpc: ArchivoRpc | null };

export const porSubir = <T>(lista: readonly ArchivoConSubida<T>[]) => lista.filter((a) => !a.rpc);

export const marcarSubido = <T>(lista: readonly ArchivoConSubida<T>[], clave: string, rpc: ArchivoRpc) =>
  lista.map((a) => (a.clave === clave ? { ...a, rpc } : a));

// Lo que va a la acción, o null si todavía falta subir algo.
export function paraMandar<T>(lista: readonly ArchivoConSubida<T>[]): ArchivoRpc[] | null {
  const subidos = lista.flatMap((a) => (a.rpc ? [a.rpc] : []));
  return subidos.length === lista.length ? subidos : null;
}

export const olvidarSubidos = <T>(lista: readonly ArchivoConSubida<T>[]) => lista.map((a) => ({ ...a, rpc: null }));

// Solo si la base dice que lo subido no sirve. "Ya estaba cargado" NO entra: puede
// ser que el envío anterior sí haya llegado, y volver a subir lo duplicaría.
export const debeVolverASubir = (error: string): boolean =>
  error === E.archivo_no_encontrado || error === E.archivos_invalidos || error === E.archivo_grande;

// Agrega sin repetir y hasta el tope; `sobran` son los que no entraron.
export function sumarArchivos<A extends { clave: string }>(lista: readonly A[], nuevos: readonly A[], maximo: number) {
  const claves = new Set(lista.map((a) => a.clave));
  const distintos = nuevos.filter((a) => !claves.has(a.clave) && Boolean(claves.add(a.clave)));
  const lugar = Math.max(0, maximo - lista.length);
  return { lista: [...lista, ...distintos.slice(0, lugar)], sobran: Math.max(0, distintos.length - lugar) };
}

// --- Envío ---
// Tras un error se refresca para traer el estado real, salvo el genérico: ahí algo
// anda mal (la base no responde) y el refresco podría dar 404 o romper la pantalla,
// borrando lo escrito.
export const convieneRefrescar = (error: string): boolean => error !== ERROR_GENERICO_AVISOS_DIRECTOS;

// Qué campo marcar y enfocar según el error.
export type CampoConError = "destinatario" | "tipo" | "tema" | "titulo" | "detalle" | "motivo" | "respuesta";

const CAMPO_DE_ERROR: Record<string, CampoConError> = {
  [E.destinatario_invalido]: "destinatario",
  [T.elegiPersona]: "destinatario",
  [E.tipo_invalido]: "tipo",
  [E.tema_invalido]: "tema",
  [E.titulo_invalido]: "titulo",
  [E.detalle_invalido]: "detalle",
  [E.motivo_obligatorio]: "motivo",
  [E.motivo_largo]: "motivo",
  [E.respuesta_vacia]: "respuesta",
};

export const campoConError = (error: string | null): CampoConError | null =>
  error === null ? null : (CAMPO_DE_ERROR[error] ?? null);

// Al corregir un campo se va su error; los demás errores quedan.
export const errorTrasEditar = (error: string | null, campo: CampoConError): string | null =>
  campoConError(error) === campo ? null : error;

// Un archivo que no se puede ni leer hace lanzar al preparador: que se vea.
export async function prepararSinLanzar<R>(preparar: () => Promise<R>): Promise<R | { ok: false; error: string }> {
  try {
    return await preparar();
  } catch {
    return { ok: false, error: T.archivoIlegible };
  }
}

// --- Histórico ---
// El mismo tamaño que usa listar_avisos_directos (migración 20261231130000).
export const AVISOS_POR_PAGINA = 20;

export const hayFiltros = (f: FiltrosAvisos): boolean =>
  Boolean(f.tema || f.estado || f.desde || f.hasta || f.texto?.trim());

// Cuántos de los que están detrás del botón "Filtros".
export const filtrosPuestos = (f: FiltrosAvisos): number => [f.tema, f.estado, f.desde, f.hasta].filter(Boolean).length;

export function tipoVacio(filtros: FiltrosAvisos, total: number): "sin_avisos" | "sin_resultados" | null {
  if (total > 0) return null;
  return hayFiltros(filtros) ? "sin_resultados" : "sin_avisos";
}

export const cantidadPaginas = (total: number): number => Math.max(1, Math.ceil(total / AVISOS_POR_PAGINA));

export const puedePaginar = (destino: number, paginas: number, buscando: boolean): boolean =>
  !buscando && destino >= 1 && destino <= paginas;

// Una página más allá del final vuelve con total 0: hay que volver a la primera.
export const paginaFueraDeRango = (total: number, pagina: number): boolean => pagina > 1 && total === 0;

export function separarPendientes<A extends { pendiente: boolean }>(avisos: readonly A[]) {
  return { pendientes: avisos.filter((a) => a.pendiente), resto: avisos.filter((a) => !a.pendiente) };
}

// Los grupos de la lista. Una novedad sin leer pesa más que estar en espera.
export function agruparAvisos<A extends { pendiente: boolean; enEspera: boolean }>(avisos: readonly A[]) {
  const { pendientes, resto } = separarPendientes(avisos);
  return {
    porAtender: pendientes,
    enEspera: resto.filter((a) => a.enEspera),
    anteriores: resto.filter((a) => !a.enEspera),
  };
}

// Lo que dice la tarjeta de una sección: lo más urgente que haya.
export function textoDeTarjeta(r: ResumenTipo): string {
  if (r.porDecidir > 0) return T.porDecidir(r.porDecidir);
  if (r.porAtender > 0) return T.porAtenderN(r.porAtender);
  if (r.enEspera > 0) return T.enEsperaN(r.enEspera);
  return T.alDia;
}

// Numera los pedidos: si las respuestas llegan desordenadas, vale la última.
export function crearTurnos() {
  let ultimo = 0;
  return { nuevo: () => ++ultimo, esVigente: (turno: number) => turno === ultimo };
}

// --- Detalle ---
// `enviada` es la última hora que ya se mandó, para no repetirla.
export function hayQueMarcarLeido({
  novedadEn,
  visible,
  enviada,
}: {
  novedadEn: string | null;
  visible: boolean;
  enviada: string | null;
}): boolean {
  return novedadEn !== null && visible && novedadEn !== enviada;
}

export type AccionConfirmada = "aprobar" | "rechazar" | "anular";

// ¿La confirmación que está abierta todavía se puede mandar?
export const accionDisponible = (accion: AccionConfirmada, posibles: { decidir: boolean; anular: boolean }): boolean =>
  accion === "anular" ? posibles.anular : posibles.decidir;

// El día y hora que acompaña al estado.
export function momentoDelEstado(
  aviso: Pick<AvisoDetalle, "estado" | "creadoEn" | "vistoEn" | "decididoEn" | "actualizadoEn"> & {
    eventos: readonly { tipo: string; creadoEn: string }[];
  },
): string {
  if (aviso.estado === "enviado") return aviso.vistoEn ?? aviso.creadoEn;
  if (aviso.estado === "anulado") {
    return aviso.eventos.find((e) => e.tipo === "anulado")?.creadoEn ?? aviso.actualizadoEn;
  }
  return aviso.decididoEn ?? aviso.actualizadoEn;
}
