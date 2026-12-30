// Pruebas del alta en lote (funciones puras, nombres inventados).
// Cómo correrlas: ver LEEME.md.
import { armarLote, generarClave, leerNombres, usuarioPara, ALFABETO_CLAVE, MAXIMO_LOTE } from "./alta-lote";

let ok = 0, mal = 0;
const check = (cond: boolean, msg: string) => { if (cond) ok++; else { mal++; console.log("FALLA:", msg); } };
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---- Leer la lista pegada ----
check(igual(leerNombres("Ana Pérez\nJuan Gómez"), ["Ana Pérez", "Juan Gómez"]), "un nombre por renglón");
check(igual(leerNombres("NOMBRE Y APELLIDO\nAna Pérez"), ["Ana Pérez"]), "saltea el encabezado de la planilla");
check(igual(leerNombres("Apellido y nombre\r\nAna Pérez"), ["Ana Pérez"]), "saltea otro encabezado y acepta CRLF");
check(igual(leerNombres("  Ana   Pérez  \n\n\t\nJuan\tGómez "), ["Ana Pérez", "Juan Gómez"]), "limpia espacios, tabs y renglones vacíos");
check(igual(leerNombres(""), []), "lista vacía");

// ---- Usuario a partir del nombre ----
check(usuarioPara("Ana Pérez") === "ana.perez", "nombre.apellido sin tildes");
check(usuarioPara("Evangelina Acuña") === "evangelina.acuna", "la ñ pasa a n");
check(usuarioPara("Romina ALbaretto") === "romina.albaretto", "todo en minúsculas");
check(usuarioPara("María José García López") === "maria.lopez", "primer nombre y último apellido");
check(usuarioPara("Juan D'Angelo") === "juan.angelo", "saca el apóstrofo");
check(usuarioPara("Cher") === "cher", "una sola palabra");
check(usuarioPara("¿?") === "", "sin letras no arma usuario");
check(usuarioPara("Maximiliano Wolfeschlegelsteinhausen").length <= 30, "no pasa de 30 caracteres");
check(!usuarioPara("Ana Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa").endsWith("."), "no termina en punto al recortar");

// ---- Armar el lote ----
const lote = armarLote("NOMBRE Y APELLIDO\nAna Pérez\nJuan Gómez\nAna Perez\nLaura Díaz\n¿?", ["laura.diaz"]);
check(!lote.demasiados, "lote chico");
check(lote.filas.length === 5, `cinco filas: ${lote.filas.length}`);
check(igual(lote.filas[0], { nombre: "Ana Pérez", usuario: "ana.perez", problema: null }), "fila válida");
check(lote.filas[1].problema === null, "otra fila válida");
check(lote.filas[2].problema === "Está repetido en la lista.", "repetido dentro de la lista");
check(lote.filas[3].problema === 'Ya existe el usuario "laura.diaz".', "usuario que ya existe");
check(lote.filas[4].problema === "No se pudo armar un usuario con este nombre.", "nombre sin letras");
check(armarLote("A", []).filas[0].problema === "El nombre tiene que tener de 2 a 80 caracteres.", "nombre muy corto");
check(armarLote("x".repeat(81) + " y", []).filas[0].problema === "El nombre tiene que tener de 2 a 80 caracteres.", "nombre muy largo");
const muchos = Array.from({ length: MAXIMO_LOTE + 1 }, (_, i) => `Persona Numero${i}`).join("\n");
check(armarLote(muchos, []).demasiados, "más del máximo");
check(!armarLote(Array.from({ length: MAXIMO_LOTE }, (_, i) => `Persona Numero${i}`).join("\n"), []).demasiados, "justo el máximo");

// ---- Contraseña provisoria ----
const azar = (bytes: number[]) => {
  let i = 0;
  return (n: number) => Uint8Array.from({ length: n }, () => bytes[i++ % bytes.length]);
};
const clave = generarClave(azar([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
check(/^[^-]{4}-[^-]{4}-[^-]{4}$/.test(clave), `formato xxxx-xxxx-xxxx: ${clave}`);
check(clave.replaceAll("-", "").length >= 10, "cumple el mínimo de 10 caracteres");
check([...clave.replaceAll("-", "")].every((c) => ALFABETO_CLAVE.includes(c)), "solo usa el alfabeto");
check(!/[0O1lIo]/.test(ALFABETO_CLAVE), "el alfabeto no tiene caracteres que se confunden");
check(clave.startsWith(ALFABETO_CLAVE.slice(0, 4)), "usa los bytes en orden");
// Los bytes que darían sesgo (>= 4 × largo del alfabeto) se descartan.
const tope = 4 * ALFABETO_CLAVE.length;
const conDescarte = generarClave(azar([255, tope, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
check(conDescarte === clave, `descarta los bytes con sesgo: ${conDescarte}`);
const reales = new Set(Array.from({ length: 200 }, () => generarClave((n) => crypto.getRandomValues(new Uint8Array(n)))));
check(reales.size === 200, "con azar real no se repiten");

// ---- Personas ya cargadas con otro usuario (se compara también el nombre completo) ----
const porNombre = armarLote("Emilio Empleado\nLaura Díaz\nMarta Ríos", ["emp.demo"], ["Emilio Empleado", "LAURA   diaz"]);
check(porNombre.filas[0].problema?.startsWith("Ya existe") === true, `mismo nombre con otro usuario: ${porNombre.filas[0].problema}`);
check(porNombre.filas[1].problema?.startsWith("Ya existe") === true, `ignora tildes, mayúsculas y espacios: ${porNombre.filas[1].problema}`);
check(porNombre.filas[2].problema === null, "un nombre nuevo se crea");
check(armarLote("Emilio Empleado", ["emp.demo"]).filas[0].problema === null, "sin nombres cargados sigue andando como antes");

console.log(`${ok} pruebas OK, ${mal} fallas`);
if (mal) process.exit(1);
