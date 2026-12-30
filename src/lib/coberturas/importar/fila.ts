// Lee una fila del Excel y la convierte en un registro limpio. Los problemas
// se anotan por tipo (nunca con datos del afiliado).
import { dniDeCuil, esCuilValido, esDniValido, LIMITES } from "../validar";
import type { Condicion } from "../textos";
import { interpretarEnvio, type EnvioFormulario } from "./formulario";
import type { Campo, MapaColumnas } from "./hojas";
import { normalizarObraSocial } from "./obras-sociales";
import { acotar, celdaATexto, clave, compactar } from "./texto";
import type { TipoHoja, TipoProblema } from "./tipos";

export type RegistroFila = {
  hoja: string;
  fila: number;
  tipo: TipoHoja;
  dni: string;
  cuil: string | null;
  nombre: string;
  codigo: string | null;
  condicion: Condicion | null;
  obraSocial: { nombre: string; plan: string | null } | null;
  provincia: string | null;
  localidad: string | null;
  diagnostico: string | null;
  porcentaje: number | null;
  envio: EnvioFormulario | null;
  medicacion: string | null;
  // En orden de importancia: si no entran todas en notas, se pierden las últimas.
  notas: string[];
};

export type FilaLeida =
  | { registro: RegistroFila; problemas: TipoProblema[] }
  // Bloqueada: no se importa. Si es un confidencial sin código, el DNI se
  // bloquea en todas las hojas (si no, saldría con nombre en las listas).
  | { registro: null; problemas: TipoProblema[]; dniBloqueado: string | null };

const PREFIJO_CODIGO = /^[A-Z0-9-]{2,20}$/;
// Los códigos reales son 5 letras mayúsculas (a lo sumo con un número). Una palabra
// así al final puede ser, en cambio, el nombre de pila de una fila sin código.
const FORMA_CODIGO = /^([A-Z]{5})[0-9]?$/;
const PALABRAS_COMUNES: ReadonlySet<string> = new Set(
  (
    "MARTA MARIA JUANA PEDRO CARLA LAURA ELENA LIDIA NORMA MIRTA DIEGO JORGE LUCAS MAURO RAMON MARIO ANGEL ROQUE NELLY ELISA IRENE FELIX MATEO LEILA LUCIA JULIA SOFIA PAULA TOMAS DANTE ROCIO ADELA ELIAS RUBEN ESTER VILMA SONIA NANCY ELVIO ALDO EMILY CELIA CLARA DELIA ELBA GLORIA HILDA JESUS JULIO LEONOR LUISA MATIAS NIEVES OMAR OSCAR RAUL RAFAEL SERGIO VIVIAN" +
    " PEREZ GOMEZ LOPEZ ROJAS ARIAS BRAVO RAMOS REYES SILVA VEGAS CASTRO SOSA PAEZ ACUNA BENITEZ"
  ).split(" "),
);
const esCodigoHiv = (token: string): boolean => {
  const letras = FORMA_CODIGO.exec(token)?.[1];
  return letras !== undefined && !PALABRAS_COMUNES.has(letras);
};
const LIMITE_MEDICACION = LIMITES.descripcionMax;

// El DNI de la columna: 7 u 8 números o, a veces, un CUIL de 11 con su
// dígito verificador (de ahí sale el DNI).
export function interpretarDni(celda: string): { dni: string; cuil: string | null } | null {
  const texto = compactar(celda).replace(/\.0+$/, "").replace(/[\s.,]/g, "");
  if (esDniValido(texto)) return { dni: texto, cuil: null };
  if (!esCuilValido(texto)) return null;
  const dni = dniDeCuil(texto);
  return esDniValido(dni) ? { dni, cuil: texto } : null;
}

type CodigoSeparado = { nombre: string; codigo: string };

function ultimaPalabra(nombre: string): { resto: string; ultima: string; palabras: number } {
  const partes = compactar(nombre).split(" ");
  return { resto: partes.slice(0, -1).join(" "), ultima: partes[partes.length - 1], palabras: partes.length };
}

// En la hoja HIV el nombre termina con un código confidencial ("APELLIDO NOMBRE FMABA").
// Solo vale si tiene la forma de los códigos reales; si no, null.
export function separarCodigo(nombre: string): CodigoSeparado | null {
  const { resto, ultima, palabras } = ultimaPalabra(nombre);
  if (palabras < 2 || !esCodigoHiv(ultima) || resto.length < LIMITES.nombreAfiliadoMin) return null;
  return { nombre: resto, codigo: ultima };
}

// Una última palabra en mayúsculas que parece un código pero no cumple la forma
// estricta (probable fila sin código: "PEREZ FALSA MARTA").
function esCodigoDudoso(nombre: string): boolean {
  const { resto, ultima, palabras } = ultimaPalabra(nombre);
  return palabras >= 2 && PREFIJO_CODIGO.test(ultima) && resto.length >= LIMITES.nombreAfiliadoMin;
}

function interpretarCondicion(celda: string): { condicion: Condicion | null; problema: TipoProblema | null } {
  const c = clave(celda);
  if (c === "") return { condicion: null, problema: null };
  if (c.startsWith("TIT")) return { condicion: "titular", problema: null };
  // Los errores de tipeo frecuentes ("ADHETENTE") empiezan igual.
  if (c.startsWith("ADH")) return { condicion: "adherente", problema: null };
  return { condicion: null, problema: "condicion_desconocida" };
}

// "70", "40-70", "70-40-40": un solo valor es el porcentaje; varios distintos, ninguno (va a notas).
function interpretarPorcentaje(celda: string): { porcentaje: number | null; nota: string | null } {
  const numeros = [...new Set((celda.match(/\d+/g) ?? []).map(Number))];
  if (numeros.length === 1 && numeros[0] >= 1 && numeros[0] <= 100) return { porcentaje: numeros[0], nota: null };
  return numeros.length === 0 ? { porcentaje: null, nota: null } : { porcentaje: null, nota: `Cobertura 70/40 en el padrón: ${compactar(celda)}` };
}

const ROTULOS_AUDITORIA: readonly (readonly [Campo, string])[] = [
  ["patologia", "patología"],
  ["tratamientoMedicamentoso", "tratamiento medicamentoso"],
  ["tratamientoPrestacional", "tratamiento prestacional"],
  ["prestadores", "prestadores"],
  ["otrasPatologias", "otras patologías"],
  ["intervenciones", "intervenciones y prótesis"],
];

export function leerFila(
  hoja: string,
  tipo: TipoHoja,
  numeroFila: number,
  celdas: readonly unknown[],
  mapa: MapaColumnas,
  hoy: string,
): FilaLeida {
  const problemas: TipoProblema[] = [];
  const texto = (campo: Campo): string => {
    const indice = mapa.columnas[campo];
    return indice === undefined ? "" : compactar(celdaATexto(celdas[indice]));
  };
  const acotado = (valor: string, max: number): string | null => {
    if (valor === "") return null;
    const r = acotar(valor, max);
    if (r.recortado) problemas.push("texto_largo");
    return r.texto;
  };

  const dni = interpretarDni(texto("dni"));
  if (!dni) return { registro: null, problemas: ["dni_invalido"], dniBloqueado: null };

  let nombre = texto("nombre");
  let codigo: string | null = null;
  if (tipo === "hiv") {
    const separado = separarCodigo(nombre);
    if (!separado) {
      const problema = esCodigoDudoso(nombre) ? "codigo_dudoso" : "codigo_confidencial_ausente";
      return { registro: null, problemas: [problema], dniBloqueado: dni.dni };
    }
    ({ nombre, codigo } = separado);
  }
  if (nombre.length < LIMITES.nombreAfiliadoMin) return { registro: null, problemas: ["nombre_vacio"], dniBloqueado: null };

  const condicion = interpretarCondicion(texto("condicion"));
  if (condicion.problema) problemas.push(condicion.problema);

  const obra = normalizarObraSocial(texto("obraSocial"));
  if (obra.tipo === "vacia") problemas.push("obra_social_vacia");
  if (obra.tipo === "desconocida") problemas.push("obra_social_desconocida");

  const cobertura = tipo === "cobertura_70_40" ? interpretarPorcentaje(texto("cobertura")) : { porcentaje: null, nota: null };
  if (cobertura.nota) problemas.push("porcentaje_ambiguo");

  const envio = mapa.columnas.envio === undefined ? null : interpretarEnvio(texto("envio"), hoy);
  if (envio?.problema) problemas.push(envio.problema);

  const notas: string[] = [];
  if (tipo === "auditoria") {
    const partes = ROTULOS_AUDITORIA.map(([campo, rotulo]) => [rotulo, texto(campo)] as const).filter(([, v]) => v !== "");
    if (partes.length > 0) notas.push(`Auditoría OSFOT: ${partes.map(([r, v]) => `${r}: ${v}`).join("; ")}`);
  }
  if (tipo === "sur") {
    const aclaracion = compactar(mapa.aclaraciones.map((i) => compactar(celdaATexto(celdas[i]))).join(" "));
    if (aclaracion !== "") notas.push(`Recupero SUR: ${aclaracion}`);
  }
  if (obra.tipo !== "vacia" && obra.nota) notas.push(obra.nota);
  if (cobertura.nota) notas.push(cobertura.nota);

  let medicacion: string | null = null;
  const completa = texto("medicamentos");
  if (completa.length >= LIMITES.descripcionMin) {
    const r = acotar(completa, LIMITE_MEDICACION);
    medicacion = r.texto;
    if (r.recortado) {
      problemas.push("medicacion_larga");
      notas.push(`Medicación completa: ${completa}`);
    }
  }

  const registro: RegistroFila = {
    hoja,
    fila: numeroFila,
    tipo,
    dni: dni.dni,
    cuil: dni.cuil,
    nombre: acotado(nombre, LIMITES.nombreAfiliadoMax) ?? nombre,
    codigo,
    condicion: condicion.condicion,
    obraSocial: obra.tipo === "conocida" ? { nombre: obra.nombre, plan: obra.plan } : null,
    provincia: acotado(texto("provincia"), LIMITES.provinciaMax),
    localidad: acotado(texto("localidad"), LIMITES.localidadMax),
    diagnostico: tipo === "auditoria" ? null : acotado(texto("patologia"), LIMITES.diagnosticoMax),
    porcentaje: cobertura.porcentaje,
    envio,
    medicacion,
    notas,
  };
  return { registro, problemas };
}
