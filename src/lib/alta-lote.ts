// Alta en lote: de una lista pegada (un nombre por renglón) a los usuarios para
// entrar, más una contraseña provisoria al azar para cada persona.
// Funciones puras: el azar entra como parámetro para poder probarlas
// (pruebas/alta-lote). Sin imports con "@/" para poder copiarlas a una carpeta suelta.
import { RE_USUARIO } from "./usuarios";

// Las cuentas se crean de a una dentro de la misma Server Action (maxDuration = 60 s en la
// página). Con 20, aunque cada alta tarde 2,5 s, el lote entra holgado en ese tiempo.
export const MAXIMO_LOTE = 20;
const NOMBRE_MINIMO = 2;
const NOMBRE_MAXIMO = 80;
const USUARIO_MAXIMO = 30;

// Sin caracteres que se confunden al leerlos o dictarlos: 0/O/o, 1/l/I, i.
export const ALFABETO_CLAVE = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const GRUPOS_CLAVE = 3;
const LARGO_GRUPO = 4;

// La primera fila de la planilla suele ser el título de la columna.
const ENCABEZADO = /^(nombres?( y apellidos?)?|apellidos?( y nombres?)?)$/i;

export type FilaLote = { nombre: string; usuario: string; problema: string | null };
export type Lote = { filas: FilaLote[]; demasiados: boolean };

export function leerNombres(texto: string): string[] {
  return texto
    .split(/\r?\n/)
    .map((renglon) => renglon.replace(/\s+/g, " ").trim())
    .filter((renglon) => renglon !== "" && !ENCABEZADO.test(renglon));
}

// Las palabras de un nombre sin tildes, en minúsculas y sin signos.
function palabrasDe(nombre: string): string[] {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

// "María José García López" -> "maria.lopez": primer nombre y último apellido,
// sin tildes, en minúsculas.
export function usuarioPara(nombre: string): string {
  const palabras = palabrasDe(nombre);
  if (palabras.length === 0) return "";
  const usuario = palabras.length === 1 ? palabras[0] : `${palabras[0]}.${palabras[palabras.length - 1]}`;
  return usuario.slice(0, USUARIO_MAXIMO).replace(/\.+$/, "");
}

type Existentes = { usuarios: Set<string>; nombres: Set<string> };

function problemaDe(nombre: string, usuario: string, vistos: Set<string>, existentes: Existentes): string | null {
  if (nombre.length < NOMBRE_MINIMO || nombre.length > NOMBRE_MAXIMO) {
    return `El nombre tiene que tener de ${NOMBRE_MINIMO} a ${NOMBRE_MAXIMO} caracteres.`;
  }
  if (!RE_USUARIO.test(usuario)) return "No se pudo armar un usuario con este nombre.";
  if (vistos.has(usuario)) return "Está repetido en la lista.";
  if (existentes.usuarios.has(usuario)) return `Ya existe el usuario "${usuario}".`;
  // Alguien cargado antes con un usuario que no es nombre.apellido: se lo reconoce por el nombre.
  if (existentes.nombres.has(palabrasDe(nombre).join(" "))) return "Ya existe una persona con este nombre.";
  return null;
}

// Las filas con problema se muestran pero no se crean. Los nombres existentes son
// opcionales: sirven para no duplicar a quien ya tiene un usuario con otra forma.
export function armarLote(texto: string, usuariosExistentes: string[], nombresExistentes: string[] = []): Lote {
  const nombres = leerNombres(texto);
  const existentes: Existentes = {
    usuarios: new Set(usuariosExistentes.map((u) => u.toLowerCase())),
    nombres: new Set(nombresExistentes.map((n) => palabrasDe(n).join(" ")).filter(Boolean)),
  };
  const vistos = new Set<string>();
  const filas = nombres.map((nombre) => {
    const usuario = usuarioPara(nombre);
    const problema = problemaDe(nombre, usuario, vistos, existentes);
    vistos.add(usuario);
    return { nombre, usuario, problema };
  });
  return { filas, demasiados: filas.length > MAXIMO_LOTE };
}

// Contraseña provisoria "xxxx-xxxx-xxxx" (12 caracteres al azar, ~69 bits).
// `bytesAlAzar` tiene que ser criptográfico (crypto.getRandomValues). Se descartan
// los bytes >= 4 × 55 para que todos los caracteres salgan con la misma probabilidad.
export function generarClave(bytesAlAzar: (cantidad: number) => Uint8Array): string {
  const tope = Math.floor(256 / ALFABETO_CLAVE.length) * ALFABETO_CLAVE.length;
  const largo = GRUPOS_CLAVE * LARGO_GRUPO;
  let caracteres = "";
  while (caracteres.length < largo) {
    for (const byte of bytesAlAzar(largo)) {
      if (byte < tope && caracteres.length < largo) caracteres += ALFABETO_CLAVE[byte % ALFABETO_CLAVE.length];
    }
  }
  const grupos = Array.from({ length: GRUPOS_CLAVE }, (_, i) => caracteres.slice(i * LARGO_GRUPO, (i + 1) * LARGO_GRUPO));
  return grupos.join("-");
}
