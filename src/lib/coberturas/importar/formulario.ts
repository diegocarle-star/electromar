// Interpreta la columna ENVIO FORMULARIO: "SI", "NO" y variantes con fecha
// ("SI actual 08/26", "SI act 09/26", "SI actual 006/26", ...).
import { esFecha } from "../cronicidad";
import { clave } from "./texto";
import type { TipoProblema } from "./tipos";

export type EnvioFormulario =
  // Con fecha: el formulario se carga con esa fecha (un mes/año vale el día 1).
  | { estado: "con_fecha"; fecha: string; problema: null }
  // "SI" sin fecha (o con una fecha que no sirve): estado "sin dato".
  | { estado: "sin_fecha"; fecha: null; problema: TipoProblema | null }
  | { estado: "sin_formulario"; fecha: null; problema: TipoProblema | null };

// Último día en que el Excel puede cargar un formulario con fecha (la base usa el
// mismo corte en private.cob_importar_afiliado): desde el 16/12/2026 la fecha la
// pone la autorización del médico.
export const ULTIMA_FECHA_FORMULARIO_EXCEL = "2026-12-15";
// Desde este día la base no carga ninguna fecha del Excel (c_cierre_fechas_excel): la pantalla lo avisa.
export const CIERRE_FECHAS_EXCEL = "2027-01-01";
const ANIO_MINIMO = 2000;
// Un año de dos dígitos fuera de [2015, año actual + 1] casi seguro es un error de tipeo.
const ANIO_DUDOSO_DESDE = 2015;
const dos = (n: number) => String(n).padStart(2, "0");
const anioCompleto = (texto: string) => (texto.length === 2 ? 2000 + Number(texto) : Number(texto));

// Un día/mes/año completo o, si no, un mes/año (que vale el día 1).
function leerFecha(texto: string, hoy: string): string | "ilegible" | "dudosa" | null {
  const completa = /(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{2}|\d{4})(?!\d)/.exec(texto);
  const mesAnio = /(\d{1,3})\s*\/\s*(\d{2}|\d{4})(?!\d)/.exec(texto);
  if (!completa && !mesAnio) return /\d/.test(texto) ? "ilegible" : null;
  const [dia, mes, anio] = completa
    ? [Number(completa[1]), Number(completa[2]), anioCompleto(completa[3])]
    : [1, Number(mesAnio?.[1]), anioCompleto(mesAnio?.[2] ?? "")];
  const dosDigitos = (completa?.[3] ?? mesAnio?.[2] ?? "").length === 2;
  if (dosDigitos && (anio < ANIO_DUDOSO_DESDE || anio > Number(hoy.slice(0, 4)) + 1)) return "dudosa";
  const iso = `${anio}-${dos(mes)}-${dos(dia)}`;
  return anio >= ANIO_MINIMO && mes >= 1 && mes <= 12 && esFecha(iso) ? iso : "ilegible";
}

export function interpretarEnvio(celda: string, hoy: string): EnvioFormulario {
  const c = clave(celda);
  if (c === "" || /^NO\b/.test(c)) return { estado: "sin_formulario", fecha: null, problema: null };
  if (!/^SI\b/.test(c)) return { estado: "sin_formulario", fecha: null, problema: "fecha_ilegible" };

  const fecha = leerFecha(c, hoy);
  if (fecha === null) return { estado: "sin_fecha", fecha: null, problema: null };
  if (fecha === "dudosa") return { estado: "sin_fecha", fecha: null, problema: "fecha_dudosa" };
  if (fecha === "ilegible") return { estado: "sin_fecha", fecha: null, problema: "fecha_ilegible" };
  // La base no acepta formularios de fecha futura.
  if (fecha > hoy) return { estado: "sin_fecha", fecha: null, problema: "fecha_futura" };
  if (fecha > ULTIMA_FECHA_FORMULARIO_EXCEL) return { estado: "sin_fecha", fecha: null, problema: "fecha_posterior_al_corte" };
  return { estado: "con_fecha", fecha, problema: null };
}
