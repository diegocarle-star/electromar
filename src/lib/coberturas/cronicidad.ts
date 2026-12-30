// Estado del formulario de cronicidad: funciones puras (sin base ni red),
// probadas en pruebas/coberturas. Sin "server-only": las usan también
// componentes del navegador.
//
// Es el espejo de public.cob_estado_cronicidad (la base): mismos bordes.
// - Vence a los 6 meses de la fecha del formulario, como Postgres
//   (fecha + interval '6 months'): si el mes no tiene ese día, el último
//   (31/08 -> 28/02, o 29/02 en año bisiesto).
// - El día del vencimiento todavía es "por vencer"; el día siguiente, "vencido".
// - "Por vencer": faltan 30 días o menos.
// - Sin fecha: "sin dato" si el Excel decía "SI" sin fecha
//   (cob_afiliados.formulario_sin_fecha); si no, "sin formulario".
// Las fechas van como texto "AAAA-MM-DD" (sin hora ni zona) y "hoy" es un
// parámetro: el día de Argentina lo pone quien llama.
import type { EstadoCronicidad } from "./textos";

export const MESES_VIGENCIA = 6;
export const DIAS_AVISO = 30;
const DIA_MS = 24 * 60 * 60 * 1000;
const FORMATO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

const partes = (fecha: string) => {
  const m = FORMATO_FECHA.exec(fecha);
  return m ? { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) } : null;
};
const dosDigitos = (n: number) => String(n).padStart(2, "0");
const enMs = (fecha: string) => {
  const p = partes(fecha);
  return p ? Date.UTC(p.anio, p.mes - 1, p.dia) : NaN;
};

// "AAAA-MM-DD" y que el día exista (nada de 30/02).
export function esFecha(fecha: unknown): fecha is string {
  if (typeof fecha !== "string") return false;
  const p = partes(fecha);
  if (!p) return false;
  const d = new Date(Date.UTC(p.anio, p.mes - 1, p.dia));
  return d.getUTCFullYear() === p.anio && d.getUTCMonth() === p.mes - 1 && d.getUTCDate() === p.dia;
}

// Suma meses pegándose al último día del mes cuando no existe ese día.
export function sumarMeses(fecha: string, meses: number): string {
  const p = partes(fecha);
  if (!p) throw new Error("fecha_invalida");
  const total = p.anio * 12 + (p.mes - 1) + meses;
  const anio = Math.floor(total / 12);
  const mes = total - anio * 12; // 0 a 11
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return `${anio}-${dosDigitos(mes + 1)}-${dosDigitos(Math.min(p.dia, ultimoDia))}`;
}

export const vencimientoFormulario = (fecha: string) => sumarMeses(fecha, MESES_VIGENCIA);

// Días de "desde" a "hasta" (negativo si "hasta" es anterior).
export const diasEntre = (desde: string, hasta: string) => Math.round((enMs(hasta) - enMs(desde)) / DIA_MS);

// Días que faltan para el vencimiento (0 = vence hoy; negativo = ya venció).
export function diasRestantes(fecha: string | null, hoy: string): number | null {
  return fecha ? diasEntre(hoy, vencimientoFormulario(fecha)) : null;
}

export function estadoCronicidad(fecha: string | null, hoy: string, sinFecha = false): EstadoCronicidad {
  const dias = diasRestantes(fecha, hoy);
  if (dias === null) return sinFecha ? "sin_dato" : "sin_formulario";
  if (dias < 0) return "vencido";
  if (dias <= DIAS_AVISO) return "por_vencer";
  return "vigente";
}

// Color del semáforo. "Sin dato" en amarillo: hay que completarlo.
export type ColorSemaforo = "verde" | "amarillo" | "rojo" | "gris";
const SEMAFORO: Record<EstadoCronicidad, ColorSemaforo> = {
  vigente: "verde",
  por_vencer: "amarillo",
  vencido: "rojo",
  sin_dato: "amarillo",
  sin_formulario: "gris",
};
export const claseSemaforo = (estado: EstadoCronicidad): ColorSemaforo => SEMAFORO[estado];
