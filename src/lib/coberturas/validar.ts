// Validaciones de Coberturas especiales: los mismos límites que la base (que
// igual vuelve a controlar todo en las RPC cob_*). Funciones puras, probadas
// en pruebas/coberturas. Sin "server-only": las usan también los formularios.
import { ENTES, ENTIDADES, esParValido } from "./ente-entidad";
import { ERRORES_ENTE_ENTIDAD } from "./ente-entidad-textos";
import { esFecha } from "./cronicidad";
import {
  CIRCUITOS,
  CONDICIONES,
  ERROR_GENERICO,
  ERRORES_COBERTURAS,
  PROGRAMAS,
  type Circuito,
  type Condicion,
  type Programa,
} from "./textos";

// Cantidad de caracteres como los cuenta la base (char_length).
export const largo = (texto: string) => [...texto].length;
// Saca espacios, tabulaciones y saltos de línea de las puntas (como la base).
export const limpiar = (texto: string) => texto.replace(/^\s+|\s+$/g, "");

export const LIMITES = {
  nombreAfiliadoMin: 2,
  nombreAfiliadoMax: 120,
  codigoMax: 20,
  planMax: 60,
  provinciaMax: 60,
  localidadMax: 80,
  lugarRetiroMax: 120,
  notasMax: 1000,
  diagnosticoMax: 200,
  descripcionMin: 2,
  descripcionMax: 200,
  cantidadMax: 1000,
  fechaMinima: "2000-01-01",
} as const;

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };
const error = (codigo: keyof typeof ERRORES_COBERTURAS): { ok: false; error: string } => ({
  ok: false,
  error: ERRORES_COBERTURAS[codigo],
});

// --- DNI y CUIL ---
export const normalizarDni = (texto: string) => texto.replace(/[\s.]/g, "");
// 7 u 8 dígitos, sin 0 adelante (igual que la base).
export const esDniValido = (dni: string) => /^[1-9]\d{6,7}$/.test(dni);

export const normalizarCuil = (texto: string) => texto.replace(/[\s.-]/g, "");
const PESOS_CUIL = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
// 11 dígitos con dígito verificador (módulo 11). Si la cuenta da 10, no es
// válido: AFIP le cambia el prefijo a 23. Espejo de private.cob_cuil_valido.
export function esCuilValido(cuil: string): boolean {
  if (!/^\d{11}$/.test(cuil)) return false;
  const suma = PESOS_CUIL.reduce((total, peso, i) => total + Number(cuil[i]) * peso, 0);
  const dv = (11 - (suma % 11)) % 11;
  return dv !== 10 && dv === Number(cuil[10]);
}
// Dígitos 3 a 10, sin el 0 de adelante (DNI de 7 dígitos).
export const dniDeCuil = (cuil: string) => cuil.slice(2, 10).replace(/^0+/, "");
export const cuilCoincideConDni = (cuil: string, dni: string) => dniDeCuil(cuil) === dni;

// --- afiliado ---
export type ProgramaAfiliado = { programa: Programa; diagnostico: string | null; porcentaje: number | null };
// Lo que recibe cob_guardar_afiliado (mismas claves que la base).
export type DatosAfiliado = {
  dni: string;
  cuil: string | null;
  cuil_titular: string | null;
  apellido_nombre: string;
  es_confidencial: boolean;
  codigo_confidencial: string | null;
  condicion: Condicion | null;
  // La obra social anterior es un dato histórico: solo se manda si el formulario la trae (llamadas de antes).
  obra_social_id?: number | null;
  // Los dos o ninguno (null = limpiar). Si faltan, la base conserva lo que había.
  ente?: string | null;
  entidad?: string | null;
  plan: string | null;
  provincia: string | null;
  localidad: string | null;
  circuito: Circuito;
  lugar_retiro: string | null;
  // Opcional: si falta, la base conserva el valor (en el alta, activo).
  activo?: boolean;
  notas: string | null;
  programas: ProgramaAfiliado[];
};

export type FormularioAfiliado = {
  dni?: unknown;
  cuil?: unknown;
  cuilTitular?: unknown;
  apellidoNombre?: unknown;
  esConfidencial?: unknown;
  codigoConfidencial?: unknown;
  condicion?: unknown;
  obraSocialId?: unknown;
  ente?: unknown;
  entidad?: unknown;
  plan?: unknown;
  provincia?: unknown;
  localidad?: unknown;
  circuito?: unknown;
  lugarRetiro?: unknown;
  activo?: unknown;
  notas?: unknown;
  programas?: unknown;
};

const esTexto = (v: unknown): v is string => typeof v === "string";
// Texto opcional: vacío = null. Devuelve "largo" si se pasa o (en una línea) tiene saltos.
function textoOpcional(v: unknown, max: number, unaLinea = true): string | null | "largo" {
  const t = esTexto(v) ? limpiar(v) : "";
  if (t === "") return null;
  return largo(t) > max || (unaLinea && /[\r\n]/.test(t)) ? "largo" : t;
}
// Número entero positivo opcional (como texto del formulario o número).
function enteroOpcional(v: unknown): number | null | "invalido" {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : "invalido";
}
const esUno = <T extends string>(lista: readonly T[], v: unknown): v is T => esTexto(v) && (lista as readonly string[]).includes(v);

function validarIdentidad(d: FormularioAfiliado): Resultado<Pick<DatosAfiliado, "dni" | "cuil" | "cuil_titular">> {
  const dni = esTexto(d.dni) ? normalizarDni(d.dni) : "";
  if (!esDniValido(dni)) return error("dni_invalido");
  const cuil = esTexto(d.cuil) ? normalizarCuil(d.cuil) : "";
  if (cuil !== "" && !esCuilValido(cuil)) return error("cuil_invalido");
  if (cuil !== "" && !cuilCoincideConDni(cuil, dni)) return error("cuil_no_coincide");
  const cuilTitular = esTexto(d.cuilTitular) ? normalizarCuil(d.cuilTitular) : "";
  if (cuilTitular !== "" && !esCuilValido(cuilTitular)) return error("cuil_titular_invalido");
  return { ok: true, datos: { dni, cuil: cuil || null, cuil_titular: cuilTitular || null } };
}

function validarConfidencial(d: FormularioAfiliado): Resultado<Pick<DatosAfiliado, "es_confidencial" | "codigo_confidencial">> {
  const esConfidencial = d.esConfidencial === true;
  const codigo = esTexto(d.codigoConfidencial) ? limpiar(d.codigoConfidencial).toUpperCase() : "";
  if (esConfidencial && !/^[A-Z0-9-]{2,20}$/.test(codigo)) return error("codigo_invalido");
  if (!esConfidencial && codigo !== "") return error("codigo_invalido");
  return { ok: true, datos: { es_confidencial: esConfidencial, codigo_confidencial: codigo || null } };
}

function validarProgramas(v: unknown): Resultado<ProgramaAfiliado[]> {
  if (!Array.isArray(v)) return error("datos_invalidos");
  const programas: ProgramaAfiliado[] = [];
  for (const p of v as { programa?: unknown; diagnostico?: unknown; porcentaje?: unknown }[]) {
    if (!esUno(PROGRAMAS, p?.programa)) return error("programa_invalido");
    if (programas.some((x) => x.programa === p.programa)) return error("programa_repetido");
    const diagnostico = textoOpcional(p.diagnostico, LIMITES.diagnosticoMax);
    if (diagnostico === "largo") return error("diagnostico_invalido");
    const porcentaje = enteroOpcional(p.porcentaje);
    if (porcentaje === "invalido" || (porcentaje !== null && (porcentaje > 100 || p.programa !== "cobertura_70_40"))) {
      return error("porcentaje_invalido");
    }
    programas.push({ programa: p.programa, diagnostico, porcentaje });
  }
  return { ok: true, datos: programas };
}

type TextosAfiliado = Pick<DatosAfiliado, "plan" | "provincia" | "localidad" | "lugar_retiro" | "notas">;
// Ente y entidad: o van los dos (un par de la lista) o ninguno; OSMITA sin ente es el caso que
// ya venía así (la base solo lo deja pasar si el afiliado ya estaba de esa forma).
type ParEnteEntidad = Pick<DatosAfiliado, "ente" | "entidad">;
const errorEnte = (codigo: keyof typeof ERRORES_ENTE_ENTIDAD): { ok: false; error: string } => ({
  ok: false,
  error: ERRORES_ENTE_ENTIDAD[codigo],
});

function validarEnteEntidad(d: FormularioAfiliado): Resultado<ParEnteEntidad> {
  if (d.ente === undefined && d.entidad === undefined) return { ok: true, datos: {} };
  const crudos = [d.ente, d.entidad].map((v) => (v === null || v === undefined ? "" : v));
  if (!crudos.every(esTexto)) return error("datos_invalidos");
  const [ente, entidad] = (crudos as string[]).map((v) => limpiar(v));
  if (ente !== "" && !(ENTES as readonly string[]).includes(ente)) return errorEnte("ente_invalido");
  if (entidad !== "" && !ENTIDADES.includes(entidad)) return errorEnte("entidad_invalida");
  if (ente !== "" && entidad === "") return errorEnte("ente_entidad_incompleto");
  if (ente === "" && entidad !== "" && !esParValido(ente, entidad)) return errorEnte("ente_entidad_incompleto");
  if (!esParValido(ente, entidad)) return errorEnte("entidad_no_corresponde");
  return { ok: true, datos: { ente: ente || null, entidad: entidad || null } };
}

function validarTextos(d: FormularioAfiliado): Resultado<TextosAfiliado> {
  const plan = textoOpcional(d.plan, LIMITES.planMax);
  if (plan === "largo") return error("plan_invalido");
  const provincia = textoOpcional(d.provincia, LIMITES.provinciaMax);
  if (provincia === "largo") return error("provincia_invalida");
  const localidad = textoOpcional(d.localidad, LIMITES.localidadMax);
  if (localidad === "largo") return error("localidad_invalida");
  const lugarRetiro = textoOpcional(d.lugarRetiro, LIMITES.lugarRetiroMax);
  if (lugarRetiro === "largo") return error("lugar_retiro_invalido");
  const notas = textoOpcional(d.notas, LIMITES.notasMax, false);
  if (notas === "largo") return error("notas_largas");
  return { ok: true, datos: { plan, provincia, localidad, lugar_retiro: lugarRetiro, notas } };
}

// Valida el formulario de alta o edición y devuelve lo que se manda a
// cob_guardar_afiliado. No manda formulario_sin_fecha (la base la conserva) y
// manda activo solo si es verdadero o falso.
export function validarAfiliado(d: FormularioAfiliado | null | undefined): Resultado<DatosAfiliado> {
  if (!d || typeof d !== "object") return error("datos_invalidos");
  const identidad = validarIdentidad(d);
  if (!identidad.ok) return identidad;
  const nombre = esTexto(d.apellidoNombre) ? limpiar(d.apellidoNombre) : "";
  if (largo(nombre) < LIMITES.nombreAfiliadoMin || largo(nombre) > LIMITES.nombreAfiliadoMax || /[\r\n]/.test(nombre)) {
    return error("nombre_afiliado_invalido");
  }
  const confidencial = validarConfidencial(d);
  if (!confidencial.ok) return confidencial;
  if (d.condicion !== "" && d.condicion !== undefined && d.condicion !== null && !esUno(CONDICIONES, d.condicion)) {
    return error("condicion_invalida");
  }
  if (!esUno(CIRCUITOS, d.circuito)) return error("circuito_invalido");
  const obraSocialId = d.obraSocialId === undefined ? undefined : enteroOpcional(d.obraSocialId);
  if (obraSocialId === "invalido") return error("obra_social_no_encontrada");
  const enteEntidad = validarEnteEntidad(d);
  if (!enteEntidad.ok) return enteEntidad;
  const textos = validarTextos(d);
  if (!textos.ok) return textos;
  const programas = validarProgramas(d.programas);
  if (!programas.ok) return programas;
  return {
    ok: true,
    datos: {
      ...identidad.datos,
      apellido_nombre: nombre,
      ...confidencial.datos,
      condicion: esUno(CONDICIONES, d.condicion) ? d.condicion : null,
      ...(obraSocialId === undefined ? {} : { obra_social_id: obraSocialId }),
      ...enteEntidad.datos,
      ...textos.datos,
      circuito: d.circuito,
      ...(typeof d.activo === "boolean" ? { activo: d.activo } : {}),
      programas: programas.datos,
    },
  };
}

// --- formulario de cronicidad y medicación ---
// Fecha del formulario ("AAAA-MM-DD"), desde 2000 y no posterior a hoy (día
// de Argentina, lo pasa quien llama). Devuelve el error o null.
export function validarFechaFormulario(fecha: unknown, hoy: string): string | null {
  if (!esFecha(fecha) || fecha < LIMITES.fechaMinima) return ERRORES_COBERTURAS.fecha_invalida;
  if (fecha > hoy) return ERRORES_COBERTURAS.fecha_futura;
  return null;
}

// Una línea de medicación habitual. Devuelve el error o null.
export function validarMedicacion(d: { descripcion: unknown; cantidadMensual: unknown }): string | null {
  const descripcion = esTexto(d.descripcion) ? limpiar(d.descripcion) : "";
  if (largo(descripcion) < LIMITES.descripcionMin || largo(descripcion) > LIMITES.descripcionMax || /[\r\n]/.test(descripcion)) {
    return ERRORES_COBERTURAS.descripcion_invalida;
  }
  if (d.cantidadMensual === "" || d.cantidadMensual === null || d.cantidadMensual === undefined) return null;
  // Como la base: primero se redondea a 2 decimales y después se controla.
  const cantidad = Math.round(Number(d.cantidadMensual) * 100) / 100;
  if (!Number.isFinite(cantidad) || cantidad <= 0 || cantidad > LIMITES.cantidadMax) return ERRORES_COBERTURAS.cantidad_invalida;
  return null;
}

// --- errores de la base ---
// El código que la base puso en el mensaje de error, si es uno conocido.
export function codigoDeError(mensaje: string): string | null {
  return Object.keys(ERRORES_COBERTURAS).find((c) => mensaje.includes(c)) ?? null;
}
// El texto para la persona (genérico si el código no es conocido: nunca el error crudo).
export function mensajeDeError(mensaje: string): string {
  const codigo = codigoDeError(mensaje);
  return codigo ? ERRORES_COBERTURAS[codigo] : ERROR_GENERICO;
}

// Acepta solo rutas internas de Coberturas para el parámetro ?volver= (evita open-redirect).
export function rutaVolverCoberturas(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const r = raw.trim();
  if (r.length === 0 || r.length > 200) return null;
  if (!r.startsWith("/coberturas") || r.startsWith("//") || r.includes("\\") || /[\r\n\0]/.test(r)) return null;
  if (r !== "/coberturas" && !r.startsWith("/coberturas/") && !r.startsWith("/coberturas?")) return null;
  return r;
}
