// Clasificación por contenido de los textos de facturación / entrega / dispensa y
// detección del lugar de entrega. Los títulos de las columnas cambiaron entre versiones de
// la planilla (la de "información de entrega" a veces trae la facturación), por eso no se
// confía en el título sino en lo que dice el texto.
import { acotar, clave, compactar } from "../importar/texto";
import { esFraseAdjudicacion } from "./adjudicacion";

const MAX_LUGAR = 120;
const FACTURACION = /\bFACTUR\w*|\bFACT\b|\bABONAD\w*|\bPAGAD\w*|\bPAGO\b/;
const AVISO_AL_AFILIADO = /\b(?:INFORM|AVIS|COMUNIC|NOTIF|LLAM|COORDIN)\w*|\bENTREG\w*/;
const NEGADO = /\bNO\s+(?:SE\s+)?(?:LE\s+)?(?:INFORM|AVIS|COMUNIC|NOTIF)/;
const FARMACIA = /\b(?:FARMACIA|FCIA|FARM)\b\.?\s*[^-–—.,;()]*/i;
const DOMICILIO = /\bDOMICILIO\b/i;
const FARMACIA_NEGADA = /\bNO\b[^()]{0,20}\b(?:FCIA|FARMACIA)\b/i;
const NUMERO_DE_FARMACIA = /\s+N\s*[°º].*$/i;

export const LUGAR_DOMICILIO = "Domicilio del afiliado";

export const esTextoFacturacion = (texto: string): boolean => FACTURACION.test(clave(texto));

// Frases de aviso al afiliado: "informado al afiliado 12/11", "se le avisó"…
export function constaAvisoAlAfiliado(texto: string): boolean {
  const c = clave(texto);
  return AVISO_AL_AFILIADO.test(c) && !NEGADO.test(c);
}

// "Informado a Dpto. Coberturas": cuenta como informado salvo que la celda traiga en
// realidad la frase de adjudicación ("se otorga a…") o solo cotizaciones sueltas.
export function cuentaComoInformado(texto: string): boolean {
  if (texto === "") return false;
  if (/INFORM|COMUNIC|MAIL|WHATSAPP/.test(clave(texto))) return true;
  return !esFraseAdjudicacion(texto) && !/\$\s*\d/.test(texto);
}

function lugarEnTexto(texto: string): string | null {
  const c = compactar(texto);
  const farmacia = FARMACIA.exec(c);
  const domicilio = DOMICILIO.test(c);
  if (domicilio && (!farmacia || FARMACIA_NEGADA.test(c) || (c.search(DOMICILIO) < farmacia.index))) {
    return LUGAR_DOMICILIO;
  }
  if (!farmacia) return null;
  const nombre = farmacia[0].replace(NUMERO_DE_FARMACIA, "").replace(/\s+/g, " ").trim();
  return nombre.length > 4 ? acotar(nombre, MAX_LUGAR).texto : null;
}

// Primer lugar identificable (farmacia o domicilio) entre los textos, en orden de prioridad.
export function extraerLugar(textos: readonly string[]): string | null {
  for (const texto of textos) {
    const lugar = lugarEnTexto(texto);
    if (lugar) return lugar;
  }
  return null;
}

// "ENTREGADO/A" cumplido: no cuenta "NO ENTREGADO", "NO FUE ENTREGADO" ni "A SER ENTREGADO".
// "PARA ENTREGAR", "A ENTREGAR" y "SE ENTREGA EL" no son esta palabra y quedan afuera solos.
const ENTREGADO = /\bENTREGAD\w*/g;
const NEGACION_PREVIA_ENTREGADO = /\b(?:(?:NO|SIN|PENDIENTE|FALTA)\s+(?:[A-Z]+\s+){0,3}|SER\s+)$/;
const VENTANA_PREVIA = 40;
// Entre la palabra y la fecha puede haber "AL AFILIADO", "EL", ":"… pero no una frase entera.
const FECHA_TRAS_ENTREGADO = /^\D{0,15}?(\d{1,2}\s*[/-]\s*\d{1,2}(?:\s*[/-]\s*\d{2,4})?)(?!\d)/;

type Entregado = { fin: number };

function entregadosCumplidos(texto: string): Entregado[] {
  const c = clave(texto);
  return [...c.matchAll(ENTREGADO)]
    .filter((m) => !NEGACION_PREVIA_ENTREGADO.test(c.slice(Math.max(0, m.index - VENTANA_PREVIA), m.index)))
    .map((m) => ({ fin: m.index + m[0].length }));
}

export const constaEntregado = (texto: string): boolean => entregadosCumplidos(texto).length > 0;

// Fechas ("25/10", "25/10/26") que siguen a un "ENTREGADO" cumplido, en el orden en que aparecen.
export function fechasDeEntregado(texto: string): string[] {
  const c = clave(texto);
  return entregadosCumplidos(texto).flatMap(({ fin }) => {
    const fecha = FECHA_TRAS_ENTREGADO.exec(c.slice(fin));
    return fecha ? [fecha[1]] : [];
  });
}
