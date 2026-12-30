// Revisa un lote antes de llamar a cob_importar_padron: claves exactas, tipos y
// largos máximos iguales a los de la base (que igual vuelve a validar todo).
// Función pura; el repo valida a mano, sin librerías.
import { TOPE_LOTE_BASE } from "./lotes";

const CLAVES_AFILIADO = [
  "dni", "cuil", "apellido_nombre", "es_confidencial", "codigo_confidencial", "condicion", "obra_social",
  "plan", "provincia", "localidad", "notas", "formularios", "formulario_sin_fecha", "programas", "medicaciones",
] as const;
const MAX_FORMULARIOS = 20;
const MAX_PROGRAMAS = 20;
const MAX_MEDICACIONES = 50;
const PATRON_DNI = /^[1-9][0-9]{6,7}$/;
const PATRON_FECHA = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => typeof v === "object" && v !== null && !Array.isArray(v);
const tieneClaves = (o: Objeto, claves: readonly string[]): boolean =>
  Object.keys(o).length === claves.length && claves.every((c) => c in o);
const esTexto = (v: unknown, max: number): boolean => typeof v === "string" && v.length <= max;
const esTextoOnulo = (v: unknown, max: number): boolean => v === null || esTexto(v, max);
const esListaDe = (v: unknown, max: number, esValido: (item: unknown) => boolean): boolean =>
  Array.isArray(v) && v.length <= max && v.every(esValido);

const esPrograma = (v: unknown): boolean =>
  esObjeto(v) && tieneClaves(v, ["programa", "diagnostico", "porcentaje"]) &&
  esTexto(v.programa, 30) && esTextoOnulo(v.diagnostico, 200) &&
  (v.porcentaje === null || (typeof v.porcentaje === "number" && Number.isInteger(v.porcentaje)));

const esMedicacion = (v: unknown): boolean =>
  esObjeto(v) && tieneClaves(v, ["descripcion", "aplica_sur"]) && esTexto(v.descripcion, 200) && typeof v.aplica_sur === "boolean";

function esAfiliado(v: unknown): boolean {
  if (!esObjeto(v) || !tieneClaves(v, CLAVES_AFILIADO)) return false;
  return (
    typeof v.dni === "string" && PATRON_DNI.test(v.dni) &&
    esTextoOnulo(v.cuil, 20) && esTexto(v.apellido_nombre, 120) &&
    typeof v.es_confidencial === "boolean" && esTextoOnulo(v.codigo_confidencial, 20) &&
    esTextoOnulo(v.condicion, 20) && esTextoOnulo(v.obra_social, 80) && esTextoOnulo(v.plan, 60) &&
    esTextoOnulo(v.provincia, 60) && esTextoOnulo(v.localidad, 80) && esTextoOnulo(v.notas, 5000) &&
    typeof v.formulario_sin_fecha === "boolean" &&
    esListaDe(v.formularios, MAX_FORMULARIOS, (f) => typeof f === "string" && PATRON_FECHA.test(f)) &&
    esListaDe(v.programas, MAX_PROGRAMAS, esPrograma) &&
    esListaDe(v.medicaciones, MAX_MEDICACIONES, esMedicacion)
  );
}

export function validarLote(lote: unknown): boolean {
  return Array.isArray(lote) && lote.length >= 1 && lote.length <= TOPE_LOTE_BASE && lote.every(esAfiliado);
}
