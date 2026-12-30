// Días y horas del chat (funciones puras, sin base ni red): se prueban en
// pruebas/chat. Sin imports con "@/" para poder probarlas sueltas; por eso
// repiten la cuenta del día de Argentina de lib/novedades/fechas.ts.
//
// Regla: el día de un mensaje es el de Argentina, no el de UTC (el servidor
// está en UTC: a las 21 h de Argentina ya es "mañana" allá).

const ZONA = "America/Argentina/Buenos_Aires";
export const MINUTOS_PARA_AGRUPAR = 5;

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
] as const;
const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;

const FORMATO_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const FORMATO_HORA = new Intl.DateTimeFormat("es-AR", {
  timeZone: ZONA,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// "AAAA-MM-DD" del día de Argentina en que cae ese instante (en-CA da justo ese formato).
const diaAR = (instante: Date | string): string => FORMATO_DIA.format(new Date(instante));

// Días desde el 1/1/1970 de un "AAAA-MM-DD" (cuenta en UTC: sin corrimientos de huso).
const diasDesdeCero = (iso: string): number => {
  const [anio, mes, dia] = iso.split("-").map(Number);
  return Math.round(Date.UTC(anio, mes - 1, dia) / 86_400_000);
};

const diasEntre = (desde: string, hasta: string) => diasDesdeCero(hasta) - diasDesdeCero(desde);

// "viernes 20 de noviembre" (con " de 2025" si no es el año de `hoy`).
function fechaLarga(iso: string, hoy: string): string {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const semana = DIAS_SEMANA[new Date(diasDesdeCero(iso) * 86_400_000).getUTCDay()];
  const base = `${semana} ${dia} de ${MESES[mes - 1]}`;
  return anio === Number(hoy.slice(0, 4)) ? base : `${base} de ${anio}`;
}

function rotuloDelDia(dia: string, hoy: string): string {
  const atras = diasEntre(dia, hoy);
  if (atras === 0) return "Hoy";
  if (atras === 1) return "Ayer";
  return fechaLarga(dia, hoy);
}

// "14:32", en hora de Argentina.
export const horaCorta = (iso: string): string => FORMATO_HORA.format(new Date(iso));

// Fecha chica para la lista de conversaciones: la hora si es de hoy, "Ayer",
// "20/11" si es de este año y "31/12/2025" si es de otro.
export function fechaParaLista(iso: string, ahora: Date): string {
  const dia = diaAR(iso);
  const hoy = diaAR(ahora);
  const atras = diasEntre(dia, hoy);
  if (atras === 0) return horaCorta(iso);
  if (atras === 1) return "Ayer";
  const [anio, mes, d] = dia.split("-");
  const corta = `${d}/${mes}`;
  return anio === hoy.slice(0, 4) ? corta : `${corta}/${anio}`;
}

export type MensajeAgrupable = { creadoEn: string; autorClave: string };
export type MensajeConSeguido<M> = M & { seguido: boolean };
export type GrupoDeDia<M> = { clave: string; rotulo: string; mensajes: MensajeConSeguido<M>[] };

// Junta los mensajes (ya en orden) por día de Argentina. Un mensaje es
// "seguido" si es del mismo autor, del mismo día y llegó a los 5 minutos o
// menos del anterior: se dibuja pegado a él.
export function agruparPorDia<M extends MensajeAgrupable>(mensajes: M[], ahora: Date): GrupoDeDia<M>[] {
  const hoy = diaAR(ahora);
  const grupos: GrupoDeDia<M>[] = [];
  let anterior: M | null = null;

  for (const m of mensajes) {
    const dia = diaAR(m.creadoEn);
    let grupo = grupos[grupos.length - 1];
    if (!grupo || grupo.clave !== dia) {
      grupo = { clave: dia, rotulo: rotuloDelDia(dia, hoy), mensajes: [] };
      grupos.push(grupo);
    }
    const seguido =
      anterior !== null &&
      grupo.mensajes.length > 0 &&
      anterior.autorClave === m.autorClave &&
      Date.parse(m.creadoEn) - Date.parse(anterior.creadoEn) <= MINUTOS_PARA_AGRUPAR * 60_000;
    grupo.mensajes.push({ ...m, seguido });
    anterior = m;
  }
  return grupos;
}
