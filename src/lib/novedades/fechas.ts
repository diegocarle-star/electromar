// Fechas de Novedades: funciones puras (sin base ni red), probadas en
// pruebas/novedades. Sin "server-only": las usan también componentes del navegador.
//
// Regla: "hoy" es SIEMPRE el día de Argentina. El servidor (Vercel) y la base
// están en UTC: a las 21 h de Argentina ya es "mañana" en UTC. Por eso las
// fechas sin hora se manejan como texto "AAAA-MM-DD" y nunca con new Date()
// "a secas" (que usa el huso del servidor).

export const ZONA = "America/Argentina/Buenos_Aires";

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

const FORMATO_ISO_AR = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// El día de hoy en Argentina, como "AAAA-MM-DD".
export function hoyAR(ahora: Date = new Date()): string {
  return FORMATO_ISO_AR.format(ahora); // en-CA da justo "AAAA-MM-DD"
}

const dos = (n: number) => String(n).padStart(2, "0");
const aISO = (anio: number, mes: number, dia: number) => `${anio}-${dos(mes)}-${dos(dia)}`;

export function partes(iso: string): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = iso.split("-").map(Number);
  return { anio, mes, dia };
}

// Días desde el 1/1/1970 de una fecha "AAAA-MM-DD" (cuenta en UTC: no hay
// horas de por medio, así que no hay corrimientos de huso ni de horario de verano).
const diasDesdeCero = (iso: string) => {
  const { anio, mes, dia } = partes(iso);
  return Math.round(Date.UTC(anio, mes - 1, dia) / 86_400_000);
};

export function sumarDias(iso: string, n: number): string {
  const f = new Date((diasDesdeCero(iso) + n) * 86_400_000);
  return aISO(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate());
}

export const diasEntre = (desde: string, hasta: string) => diasDesdeCero(hasta) - diasDesdeCero(desde);

export const esBisiesto = (anio: number) => anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);

export function diasDelMes(mes: number): number {
  if (mes === 2) return 29; // sin año: el 29/2 es válido
  return [4, 6, 9, 11].includes(mes) ? 30 : 31;
}

// Mismo control que la base (private.dia_mes_valido).
export function diaMesValido(dia: number, mes: number): boolean {
  return (
    Number.isInteger(dia) && Number.isInteger(mes) && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(mes)
  );
}

// Ese día y mes en un año dado. El 29/2 en un año no bisiesto pasa al 28/2.
export function fechaEnAnio(dia: number, mes: number, anio: number): string {
  const d = mes === 2 && dia === 29 && !esBisiesto(anio) ? 28 : dia;
  return aISO(anio, mes, d);
}

// La próxima vez que cae ese día y mes, desde "hoy" (incluido). Pasa bien por
// fin de año: el 2/1 visto desde el 28/12 es el del año siguiente.
export function proximaFecha(dia: number, mes: number, hoy: string): string {
  const { anio } = partes(hoy);
  const esteAnio = fechaEnAnio(dia, mes, anio);
  return esteAnio >= hoy ? esteAnio : fechaEnAnio(dia, mes, anio + 1);
}

export const faltanDias = (dia: number, mes: number, hoy: string) => diasEntre(hoy, proximaFecha(dia, mes, hoy));

export function textoFaltan(n: number): string {
  if (n === 0) return "Hoy";
  if (n === 1) return "Mañana";
  return `En ${n} días`;
}

// "17 de noviembre"
export const diaMesLargo = (dia: number, mes: number) => `${dia} de ${MESES[mes - 1]}`;

// "martes 17 de noviembre" (de una fecha "AAAA-MM-DD")
export function fechaLarga(iso: string): string {
  const { mes, dia } = partes(iso);
  const semana = DIAS_SEMANA[new Date(diasDesdeCero(iso) * 86_400_000).getUTCDay()];
  return `${semana} ${diaMesLargo(dia, mes)}`;
}

// Partes sueltas para la cabecera de "Notificaciones del día":
// { dia: 17, semana: "martes", mes: "noviembre" }
export function diaSemanaMes(iso: string): { dia: number; semana: string; mes: string } {
  const { mes, dia } = partes(iso);
  return { dia, semana: DIAS_SEMANA[new Date(diasDesdeCero(iso) * 86_400_000).getUTCDay()], mes: MESES[mes - 1] };
}

// "17/11/2026" (de una fecha "AAAA-MM-DD")
export function fechaCorta(iso: string): string {
  const { anio, mes, dia } = partes(iso);
  return `${dos(dia)}/${dos(mes)}/${anio}`;
}

// Un comunicado va al recuadro "Hoy" si está publicado y "destacar hasta"
// es hoy o más adelante (en Argentina).
export function estaDestacado(c: { estado: string; destacarHasta: string | null }, hoy: string): boolean {
  return c.estado === "publicado" && c.destacarHasta !== null && c.destacarHasta >= hoy;
}

// ¿Va en "Notificaciones del día"? (F2 de Baltazar + leídas del 27/11)
// - publicado y todavía no leído por quien mira (`leidoEn`: lo abrió o, si pide
//   confirmación, lo confirmó);
// - y además destacado hasta hoy, o que pide confirmación: esos no se van del
//   inicio hasta que la persona confirma, aunque ya haya pasado "destacar hasta".
export function estaEnInicio(
  c: { estado: string; destacarHasta: string | null; pideConfirmacion: boolean },
  hoy: string,
  leidoEn: string | null,
): boolean {
  if (c.estado !== "publicado" || leidoEn) return false;
  return estaDestacado(c, hoy) || c.pideConfirmacion;
}

// Lo que cae entre hoy y los próximos `dias` días (con cuántos faltan),
// ordenado por fecha. Sirve para efemérides (que no traen año).
export function proximas<T extends { dia: number; mes: number }>(
  lista: T[],
  hoy: string,
  dias: number,
): (T & { fecha: string; faltan: number })[] {
  return lista
    .map((x) => {
      const fecha = proximaFecha(x.dia, x.mes, hoy);
      return { ...x, fecha, faltan: diasEntre(hoy, fecha) };
    })
    .filter((x) => x.faltan <= dias)
    .sort((a, b) => a.faltan - b.faltan);
}

// ¿Es una fecha "AAAA-MM-DD" que existe?
export function esFechaISO(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const { anio, mes, dia } = partes(texto);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= (mes === 2 ? (esBisiesto(anio) ? 29 : 28) : diasDelMes(mes));
}
