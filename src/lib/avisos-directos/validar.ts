// Validaciones del navegador y del servidor para Avisos directos (la base
// vuelve a controlar todo). Sin "server-only". Errores: el texto visible.
import { esFechaIso } from "../inasistencias/dias";
import { MAX_ARCHIVOS_AVISO, MAX_ARCHIVOS_RESPUESTA, UUID, validarArchivos } from "./archivos";
import { ERROR_GENERICO_AVISOS_DIRECTOS, ERRORES_AVISOS_DIRECTOS as E } from "./textos";
import {
  ESTADOS_VISIBLES,
  TEMAS_AVISO,
  TIPOS_AVISO,
  type ArchivoRpc,
  type EstadoVisible,
  type TemaAviso,
  type TipoAviso,
} from "./tipos";

export { validarArchivos };

export const LIMITES_AVISOS_DIRECTOS = {
  tituloMin: 3,
  tituloMax: 120,
  detalleMax: 4000,
  respuestaMax: 2000,
  motivoMax: 500,
  busquedaMax: 200,
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

export type DatosAvisoNuevo = {
  destinatario: string;
  tema: TemaAviso;
  titulo: string;
  detalle: string;
  // Sin tipo (una pestaña abierta desde antes de las secciones): lo decide la base con pideDecision.
  tipo?: TipoAviso;
  pideDecision: boolean;
  archivos: ArchivoRpc[];
};
export type DatosRespuesta = { texto: string | null; archivos: ArchivoRpc[] };
export type DatosDecision = { decision: "aprobado" | "rechazado"; motivo: string | null };
export type DatosFiltros = {
  tipo?: TipoAviso;
  tema: TemaAviso | null;
  estado: EstadoVisible | null;
  desde: string | null;
  hasta: string | null;
  texto: string | null;
};

const PATRON_ID = new RegExp(`^${UUID}$`);
const vacio = (v: unknown) => v === undefined || v === null || v === "";
const esTipo = (v: unknown): v is TipoAviso => (TIPOS_AVISO as readonly unknown[]).includes(v);
const mal = (error: string) => ({ ok: false as const, error });
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
// Solo recorta los extremos, como la base: los renglones del texto se conservan.
const recortar = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
// Caracteres reales (como char_length en la base), no unidades de UTF-16.
const largo = (texto: string): number => [...texto].length;

export function validarAvisoNuevo(entrada: unknown, quienSube: string): Resultado<DatosAvisoNuevo> {
  if (!esObjeto(entrada)) return mal(ERROR_GENERICO_AVISOS_DIRECTOS);
  const { destinatario, tema, tipo } = entrada;
  if (typeof destinatario !== "string" || !PATRON_ID.test(destinatario)) return mal(E.destinatario_invalido);
  if (tipo !== undefined && !esTipo(tipo)) return mal(E.tipo_invalido);
  if (!(TEMAS_AVISO as readonly unknown[]).includes(tema)) return mal(E.tema_invalido);
  const titulo = recortar(entrada.titulo);
  if (largo(titulo) < LIMITES_AVISOS_DIRECTOS.tituloMin || largo(titulo) > LIMITES_AVISOS_DIRECTOS.tituloMax) {
    return mal(E.titulo_invalido);
  }
  const detalle = recortar(entrada.detalle);
  if (detalle === "" || largo(detalle) > LIMITES_AVISOS_DIRECTOS.detalleMax) return mal(E.detalle_invalido);
  const archivos = validarArchivos(entrada.archivos ?? [], quienSube, MAX_ARCHIVOS_AVISO);
  if (!archivos.ok) return archivos;
  return {
    ok: true,
    datos: {
      destinatario,
      tema: tema as TemaAviso,
      titulo,
      detalle,
      tipo,
      pideDecision: tipo ? tipo === "decision" : entrada.pideDecision === true,
      archivos: archivos.archivos,
    },
  };
}

export function validarRespuesta(entrada: unknown, quienSube: string): Resultado<DatosRespuesta> {
  if (!esObjeto(entrada)) return mal(E.respuesta_vacia);
  const texto = recortar(entrada.texto);
  if (largo(texto) > LIMITES_AVISOS_DIRECTOS.respuestaMax) return mal(E.respuesta_larga);
  const archivos = validarArchivos(entrada.archivos ?? [], quienSube, MAX_ARCHIVOS_RESPUESTA);
  if (!archivos.ok) return archivos;
  if (texto === "" && archivos.archivos.length === 0) return mal(E.respuesta_vacia);
  return { ok: true, datos: { texto: texto === "" ? null : texto, archivos: archivos.archivos } };
}

// El motivo de un rechazo o de una anulación: obligatorio, de 1 a 500.
function validarMotivo(motivo: unknown): Resultado<string> {
  const limpio = recortar(motivo);
  if (limpio === "") return mal(E.motivo_obligatorio);
  if (largo(limpio) > LIMITES_AVISOS_DIRECTOS.motivoMax) return mal(E.motivo_largo);
  return { ok: true, datos: limpio };
}

export function validarDecision(entrada: { decision: unknown; motivo?: unknown }): Resultado<DatosDecision> {
  const { decision } = entrada;
  if (decision === "aprobado") return { ok: true, datos: { decision, motivo: null } };
  if (decision !== "rechazado") return mal(E.decision_invalida);
  const motivo = validarMotivo(entrada.motivo);
  return motivo.ok ? { ok: true, datos: { decision, motivo: motivo.datos } } : motivo;
}

export function validarAnulacion(motivo: unknown): Resultado<string> {
  return validarMotivo(motivo);
}

export function validarFiltros(entrada: unknown): Resultado<DatosFiltros> {
  if (!esObjeto(entrada)) return mal(E.filtro_invalido);
  const { tipo, tema, estado, desde, hasta } = entrada;
  const texto = recortar(entrada.texto);
  const temaOk = vacio(tema) || (TEMAS_AVISO as readonly unknown[]).includes(tema);
  const estadoOk = vacio(estado) || (ESTADOS_VISIBLES as readonly unknown[]).includes(estado);
  const fechasOk = (vacio(desde) || esFechaIso(desde)) && (vacio(hasta) || esFechaIso(hasta));
  const ordenOk = vacio(desde) || vacio(hasta) || String(desde) <= String(hasta);
  if (!vacio(tipo) && !esTipo(tipo)) return mal(E.filtro_invalido);
  if (!temaOk || !estadoOk || !fechasOk || !ordenOk || largo(texto) > LIMITES_AVISOS_DIRECTOS.busquedaMax) {
    return mal(E.filtro_invalido);
  }
  const oNull = <T>(v: unknown) => (vacio(v) ? null : (v as T));
  return {
    ok: true,
    datos: {
      tipo: esTipo(tipo) ? tipo : undefined,
      tema: oNull<TemaAviso>(tema),
      estado: oNull<EstadoVisible>(estado),
      desde: oNull<string>(desde),
      hasta: oNull<string>(hasta),
      texto: oNull<string>(texto),
    },
  };
}
