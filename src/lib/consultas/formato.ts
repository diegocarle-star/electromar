// Funciones puras de "Consultas" (sin base ni red): se prueban en
// pruebas/consultas. La base vuelve a validar todo: esto es para avisar
// antes de enviar y para dibujar el chat.
import type { AdjuntoChat, MensajeChat } from "@/lib/chat/tipos";
import { TEXTOS } from "./textos";

export const LARGO_MAXIMO = 2000;
export const MINIMO_APERTURA = 5; // el mensaje que abre una consulta
export const MINIMO_MENSAJE = 1; // los siguientes

export type Vista = "empleado" | "admin";
export type Lado = "propio" | "ajeno";
export type ProblemaTexto = "texto_corto" | "texto_vacio" | "texto_largo";

// Cantidad de caracteres como los cuenta la base (char_length): un emoji
// cuenta 1, aunque en JavaScript "length" diga 2.
export const largo = (texto: string) => [...texto].length;

// Saca espacios, tabulaciones y saltos de línea de las puntas (como la base).
export const limpiarTexto = (texto: string) => texto.replace(/^\s+|\s+$/g, "");

export function validarTexto(texto: string, minimo: number): ProblemaTexto | null {
  const n = largo(limpiarTexto(texto));
  if (n < minimo) return minimo > 1 ? "texto_corto" : "texto_vacio";
  if (n > LARGO_MAXIMO) return "texto_largo";
  return null;
}

// De qué lado va cada burbuja. El empleado ve a la derecha lo suyo (lo que
// no escribió un admin); el admin ve a la derecha lo de los admins.
export function ladoDeMensaje(deAdmin: boolean, vista: Vista): Lado {
  return deAdmin === (vista === "admin") ? "propio" : "ajeno";
}

// Nombre que se muestra arriba de una burbuja (null = no se muestra).
// - Las del otro lado siempre llevan nombre.
// - Del lado propio, solo en la vista de admin y si la escribió OTRO admin.
export function etiquetaAutor(
  m: { deAdmin: boolean; autorId: string | null; autorNombre: string | null; autorUsuario: string | null },
  vista: Vista,
  yoId: string,
): string | null {
  const nombre = m.autorNombre || m.autorUsuario || (m.deAdmin ? TEXTOS.administracion : TEXTOS.usuarioBorrado);
  if (ladoDeMensaje(m.deAdmin, vista) === "ajeno") return nombre;
  if (vista === "admin" && m.autorId !== yoId) return nombre;
  return null;
}

export type MensajeDeConsulta = {
  id: number;
  autorId: string | null;
  autorUsuario: string | null;
  autorNombre: string | null;
  deAdmin: boolean;
  texto: string;
  creadoEn: string;
  adjunto?: AdjuntoChat;
};

// Los mensajes de una consulta ya listos para el chat compartido: de qué lado
// va cada uno y qué nombre lleva, según quién mira. La clave de autor agrupa
// los mensajes seguidos de una misma persona (si se borró su usuario, por lado).
export function mensajesParaChat(mensajes: MensajeDeConsulta[], vista: Vista, yoId: string): MensajeChat[] {
  return mensajes.map((m) => ({
    id: m.id,
    texto: m.texto,
    creadoEn: m.creadoEn,
    propio: ladoDeMensaje(m.deAdmin, vista) === "propio",
    autor: etiquetaAutor(m, vista, yoId),
    autorClave: m.autorId ?? (m.deAdmin ? "admin" : "empleado"),
    ...(m.adjunto ? { adjunto: m.adjunto } : {}),
  }));
}

type Ultimo = { ultimoMensajeDe: "empleado" | "admin"; ultimoMensajeEn: string; vistoPorAutorEn: string | null };

// El dueño tiene una respuesta sin leer: lo último lo escribió un admin
// después de la última vez que abrió la consulta.
export function tieneRespuestaNueva(c: Ultimo): boolean {
  if (c.ultimoMensajeDe !== "admin") return false;
  if (!c.vistoPorAutorEn) return true;
  return Date.parse(c.ultimoMensajeEn) > Date.parse(c.vistoPorAutorEn);
}

// Punto de "sin leer" de los admins en la lista: lo último lo escribió el
// empleado y ningún admin la abrió después. Es distinto de esperaRespuesta:
// ese sigue valiendo (y cuenta en el menú) hasta que un admin responda o la
// resuelva, aunque ya la haya abierto.
export function sinLeerAdmin(c: {
  ultimoMensajeDe: "empleado" | "admin";
  ultimoMensajeEn: string;
  vistoPorAdminEn: string | null;
}): boolean {
  if (c.ultimoMensajeDe !== "empleado") return false;
  if (!c.vistoPorAdminEn) return true;
  return Date.parse(c.ultimoMensajeEn) > Date.parse(c.vistoPorAdminEn);
}

// Para los admins: lo último lo escribió el empleado y no está resuelta.
export function esperaRespuesta(c: { ultimoMensajeDe: "empleado" | "admin"; estado: string }): boolean {
  return c.ultimoMensajeDe === "empleado" && c.estado !== "resuelto";
}

// Primera línea con texto, recortada (para las listas).
export function primeraLinea(texto: string, maximo = 120): string {
  const linea = (texto.split(/\r?\n/).find((l) => l.trim() !== "") ?? "").trim();
  const letras = [...linea];
  return letras.length > maximo ? letras.slice(0, maximo - 1).join("").trimEnd() + "…" : linea;
}

// Número de consulta para mostrar.
export const numeroConsulta = (id: number) => `#${id}`;

// Traduce el error de la base a un código conocido (o null).
export function codigoDeError(mensaje: string, conocidos: readonly string[]): string | null {
  return conocidos.find((c) => mensaje.includes(c)) ?? null;
}
