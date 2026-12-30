// Validación de los formularios que autoriza el médico: los mismos límites y
// códigos que la base (que igual vuelve a controlar todo). Funciones puras,
// probadas en pruebas/coberturas/formularios.prueba.ts. Sin "server-only".
import { esUnidadConcentracion, esUnidadDosis, parsearDecimalDosis, type UnidadConcentracion, type UnidadDosis } from "../dosis";
import { largo, limpiar } from "../validar";
import { esArchivoFormularioSubido } from "./archivos";
import { clave } from "./comparar";
import { textoErrorFormulario } from "./textos";
import type { MedicamentoRpc, ParametrosDecidir, ParametrosEnviar } from "./tipos";

export const LIMITES_FORMULARIO = {
  medicamentosMax: 20,
  archivosMax: 5,
  nombreGenericoMin: 2,
  nombreGenericoMax: 100,
  presentacionMax: 90,
  dosisDiariaMax: 80,
  posologiaMax: 500,
  motivoMin: 3,
  motivoMax: 500,
} as const;
const L = LIMITES_FORMULARIO;

// Un medicamento como lo tiene la pantalla. cambioDosis null = sin marcar.
// Los campos numéricos de dosis/envase son opcionales en el tipo por compatibilidad
// con formularios previos; en formularios nuevos se exigen (o aDemanda = true).
export type FormularioMedicamento = {
  nombreGenerico: string;
  presentacion: string;
  dosisDiaria: string;
  cambioDosis: boolean | null;
  posologia: string;
  aDemanda?: boolean;
  dosisCantidad?: string;
  dosisUnidad?: UnidadDosis | "";
  envaseCantidad?: string;
  envaseUnidad?: UnidadDosis | "";
  concentracionValor?: string;
  concentracionUnidad?: UnidadConcentracion | "";
};
export const MEDICAMENTO_VACIO: FormularioMedicamento = {
  nombreGenerico: "",
  presentacion: "",
  dosisDiaria: "",
  cambioDosis: null,
  posologia: "",
  aDemanda: false,
  dosisCantidad: "",
  dosisUnidad: "comprimidos",
  envaseCantidad: "",
  envaseUnidad: "comprimidos",
  concentracionValor: "",
  concentracionUnidad: "",
};

export type OpcionesValidacionFormulario = { exigirDosisNumerica?: boolean };

export type FormularioSolicitud = {
  afiliadoId: number;
  medicamentos: FormularioMedicamento[];
  archivos: { ruta: string; nombre: string; mime: string }[];
};

// indice: qué medicamento está mal (desde 0), para marcarlo en la pantalla.
export type ErrorFormulario = { ok: false; codigo: string; error: string; indice?: number };
export type ResultadoFormulario<T> = { ok: true; datos: T } | ErrorFormulario;

const error = (codigo: string, indice?: number): ErrorFormulario => ({
  ok: false,
  codigo,
  error: textoErrorFormulario(codigo) ?? codigo,
  ...(indice === undefined ? {} : { indice }),
});

// Texto limpio dentro de los límites, o null si no cumple.
function texto(valor: unknown, min: number, max: number, unaLinea = true): string | null {
  if (typeof valor !== "string") return null;
  const v = limpiar(valor);
  if (largo(v) < min || largo(v) > max || (unaLinea && /[\r\n]/.test(v))) return null;
  return v;
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function validarMedicamento(m: unknown, opciones?: OpcionesValidacionFormulario): ResultadoFormulario<MedicamentoRpc> {
  if (!esObjeto(m)) return error("datos_invalidos");
  const nombre = texto(m.nombreGenerico, L.nombreGenericoMin, L.nombreGenericoMax);
  if (nombre === null) return error("generico_invalido");
  const presentacion = texto(m.presentacion, 1, L.presentacionMax);
  if (presentacion === null) return error("presentacion_requerida");
  const dosis = texto(m.dosisDiaria, 1, L.dosisDiariaMax);
  if (dosis === null) return error("dosis_invalida");
  if (typeof m.cambioDosis !== "boolean") return error("cambio_dosis_requerido");
  const posologia = texto(m.posologia, 1, L.posologiaMax, false);
  if (posologia === null) return error("posologia_invalida");

  const exigir = opciones?.exigirDosisNumerica === true;
  const hayCamposDosis =
    exigir ||
    m.aDemanda === true ||
    (m.dosisCantidad !== undefined && m.dosisCantidad !== null && String(m.dosisCantidad).trim() !== "") ||
    (m.envaseCantidad !== undefined && m.envaseCantidad !== null && String(m.envaseCantidad).trim() !== "") ||
    (m.concentracionValor !== undefined && m.concentracionValor !== null && String(m.concentracionValor).trim() !== "");

  if (!hayCamposDosis) {
    return {
      ok: true,
      datos: { nombre_generico: nombre, presentacion, dosis_diaria: dosis, cambio_dosis: m.cambioDosis, posologia },
    };
  }

  const aDemanda = m.aDemanda === true;
  const dosisCant = parsearDecimalDosis(m.dosisCantidad);
  if (dosisCant === "invalido") return error("dosis_valor_invalido");
  const dosisUnidRaw = typeof m.dosisUnidad === "string" ? m.dosisUnidad.trim() : "";
  if (dosisUnidRaw !== "" && !esUnidadDosis(dosisUnidRaw)) return error("dosis_unidad_invalida");
  const dosisUnid = dosisCant !== null && esUnidadDosis(dosisUnidRaw) ? dosisUnidRaw : null;

  if (aDemanda) {
    if (dosisCant !== null) return error("dosis_valor_invalido");
  } else {
    if (dosisCant === null) {
      if (exigir) return error("dosis_valor_invalido");
    } else if (dosisUnid === null) {
      return error("dosis_unidad_invalida");
    }
  }

  const envCant = parsearDecimalDosis(m.envaseCantidad);
  if (envCant === "invalido") return error("envase_valor_invalido");
  const envUnidRaw = typeof m.envaseUnidad === "string" ? m.envaseUnidad.trim() : "";
  if (envUnidRaw !== "" && !esUnidadDosis(envUnidRaw)) return error("envase_unidad_invalida");
  const envUnid = envCant !== null && esUnidadDosis(envUnidRaw) ? envUnidRaw : null;

  if (!aDemanda && exigir && envCant === null) return error("envase_valor_invalido");
  if (envCant !== null && envUnid === null) return error("envase_unidad_invalida");

  const concVal = parsearDecimalDosis(m.concentracionValor);
  if (concVal === "invalido") return error("concentracion_invalida");
  const concUnidRaw = typeof m.concentracionUnidad === "string" ? m.concentracionUnidad.trim() : "";
  if (concUnidRaw !== "" && !esUnidadConcentracion(concUnidRaw)) return error("concentracion_invalida");
  if (concVal !== null && !esUnidadConcentracion(concUnidRaw)) return error("concentracion_invalida");
  if (concVal === null && concUnidRaw !== "") return error("concentracion_invalida");
  const concUnid = concVal !== null && esUnidadConcentracion(concUnidRaw) ? concUnidRaw : null;

  return {
    ok: true,
    datos: {
      nombre_generico: nombre,
      presentacion,
      dosis_diaria: dosis,
      cambio_dosis: m.cambioDosis,
      posologia,
      a_demanda: aDemanda,
      dosis_cantidad: aDemanda ? null : dosisCant,
      dosis_unidad: aDemanda ? null : dosisUnid,
      envase_cantidad: envCant,
      envase_unidad: envUnid,
      concentracion_valor: concVal,
      concentracion_unidad: concUnid,
    },
  };
}

// Lo que hace "igual" a un medicamento: genérico, presentación, dosis y
// posología, sin distinguir mayúsculas, tildes ni espacios (como la base).
export const claveMedicamento = (m: { nombreGenerico: string; presentacion: string; dosisDiaria: string; posologia: string }): string =>
  [m.nombreGenerico, m.presentacion, m.dosisDiaria, m.posologia].map(clave).join("|");

// Desde qué medicamento hay uno repetido (índice desde 0), o null.
export function indiceRepetido(medicamentos: readonly { nombreGenerico: string; presentacion: string; dosisDiaria: string; posologia: string }[]): number | null {
  const vistos = new Set<string>();
  for (const [i, m] of medicamentos.entries()) {
    const k = claveMedicamento(m);
    if (vistos.has(k)) return i;
    vistos.add(k);
  }
  return null;
}

// La solicitud completa, lista para cob_enviar_formulario. perfilId: quien
// envía (los archivos tienen que ser de su carpeta).
export function validarSolicitud(
  d: unknown,
  perfilId: string,
  opciones?: OpcionesValidacionFormulario,
): ResultadoFormulario<ParametrosEnviar> {
  if (!esObjeto(d)) return error("datos_invalidos");
  const { afiliadoId, medicamentos, archivos } = d;
  if (typeof afiliadoId !== "number" || !Number.isSafeInteger(afiliadoId) || afiliadoId <= 0) return error("datos_invalidos");
  if (!Array.isArray(medicamentos) || !Array.isArray(archivos)) return error("datos_invalidos");
  if (medicamentos.length === 0) return error("medicamentos_requeridos");
  if (medicamentos.length > L.medicamentosMax) return error("demasiados_medicamentos");
  if (archivos.length === 0) return error("archivos_requeridos");
  if (archivos.length > L.archivosMax) return error("demasiados_archivos");

  const meds: MedicamentoRpc[] = [];
  for (const [i, m] of medicamentos.entries()) {
    const v = validarMedicamento(m, opciones);
    if (!v.ok) return error(v.codigo, i);
    meds.push(v.datos);
  }

  const listaArchivos: unknown[] = archivos;
  if (!listaArchivos.every((a) => esArchivoFormularioSubido(a, perfilId))) return error("adjunto_invalido");
  if (new Set(listaArchivos.map((a) => a.ruta)).size !== listaArchivos.length) return error("adjunto_usado");
  return { ok: true, datos: { p_afiliado_id: afiliadoId, p_medicamentos: meds, p_archivos: listaArchivos } };
}

// El envío de verdad: la solicitud completa y, además, sin medicamentos
// repetidos (validarSolicitud revisa la forma de cada dato; esto, la lista).
export function validarEnvio(
  d: unknown,
  perfilId: string,
  opciones?: OpcionesValidacionFormulario,
): ResultadoFormulario<ParametrosEnviar> {
  const v = validarSolicitud(d, perfilId, opciones);
  if (!v.ok) return v;
  const repetido = indiceRepetido(
    v.datos.p_medicamentos.map((m) => ({ nombreGenerico: m.nombre_generico, presentacion: m.presentacion, dosisDiaria: m.dosis_diaria, posologia: m.posologia })),
  );
  return repetido === null ? v : error("medicamento_repetido", repetido);
}

// Autorizar va sin motivo; rechazar lo exige.
export function validarDecision(autoriza: unknown, motivo: unknown): ResultadoFormulario<ParametrosDecidir> {
  if (typeof autoriza !== "boolean" || (motivo !== null && motivo !== undefined && typeof motivo !== "string")) return error("datos_invalidos");
  const m = limpiar(motivo ?? "");
  if (autoriza) return m ? error("datos_invalidos") : { ok: true, datos: { p_autoriza: true, p_motivo: null } };
  if (largo(m) < L.motivoMin) return error("motivo_requerido");
  if (largo(m) > L.motivoMax) return error("motivo_invalido");
  return { ok: true, datos: { p_autoriza: false, p_motivo: m } };
}
