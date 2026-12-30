// Fechas y horas en zona horaria IANA (por defecto America/Argentina/Buenos_Aires).
// Funciones puras: el reloj se pasa (`ahora`); nunca `Date.now()` ni `new Date()`
// a secas para fechas sin hora. Nunca offset fijo: la conversión usa `Intl`
// con la zona IANA. No se agrega ninguna librería de fechas.

export const ZONA = "America/Argentina/Buenos_Aires";

const MS_MINUTO = 60_000;

const dos = (n: number) => String(n).padStart(2, "0");

// ---------- Partes en una zona ----------

export type PartesZona = {
  anio: number;
  mes: number; // 1–12
  dia: number; // 1–31
  hora: number; // 0–23
  minuto: number; // 0–59
  segundo: number; // 0–59
};

const formatos = new Map<string, Intl.DateTimeFormat>();

function formatoZona(zona: string): Intl.DateTimeFormat {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatos.set(zona, f);
  }
  return f;
}

// Descompone un instante en sus partes locales dentro de `zona`.
export function partesEnZona(ahora: Date, zona: string = ZONA): PartesZona {
  const p: Record<string, string> = {};
  for (const parte of formatoZona(zona).formatToParts(ahora)) {
    if (parte.type !== "literal") p[parte.type] = parte.value;
  }
  return {
    anio: Number(p.year),
    mes: Number(p.month),
    dia: Number(p.day),
    hora: Number(p.hour === "24" ? "0" : p.hour),
    minuto: Number(p.minute),
    segundo: Number(p.second),
  };
}

// El día calendario en `zona`, como "AAAA-MM-DD".
export function hoyEnZona(ahora: Date, zona: string = ZONA): string {
  const p = partesEnZona(ahora, zona);
  return `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`;
}

// Minutos desde la medianoche local en `zona` (con segundos y milisegundos
// fraccionarios). 14:30 → 870. Nunca `new Date()` a secas.
export function minutosDesdeMedianoche(ahora: Date, zona: string = ZONA): number {
  const p = partesEnZona(ahora, zona);
  const milis = ahora.getMilliseconds();
  return p.hora * 60 + p.minuto + p.segundo / 60 + milis / MS_MINUTO;
}

// ---------- Tiempos sin hora ----------

// "HH:MM" o "HH:MM:SS" (Postgres `time`) → minutos desde la medianoche
// (fraccionarios con segundos). Devuelve NaN si no se puede leer.
export function tiempoAMinutos(valor: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/.exec(valor.trim());
  if (!m) return NaN;
  const hora = Number(m[1]);
  const minuto = Number(m[2]);
  const segundo = Number(m[3] ?? "0");
  if (hora > 24 || minuto > 59 || segundo >= 60) return NaN;
  return hora * 60 + minuto + segundo / 60;
}

// "HH:MM[:SS]" → "HH:MM". Si no se puede leer, devuelve el valor tal cual.
export function horaMinuto(valor: string): string {
  const minutos = tiempoAMinutos(valor);
  if (Number.isNaN(minutos)) return valor;
  const h = Math.floor(minutos / 60);
  const m = Math.floor(minutos % 60);
  return `${dos(h)}:${dos(m)}`;
}

// ---------- Fechas "AAAA-MM-DD" ----------

export function esFechaISO(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [anio, mes, dia] = texto.split("-").map(Number);
  if (mes < 1 || mes > 12 || dia < 1) return false;
  const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const diasMes = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dia <= diasMes[mes - 1];
}

// Suma `n` días calendario a "AAAA-MM-DD" (sin huso: aritmética en UTC).
export function sumarDiasISO(iso: string, n: number): string {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(anio, mes - 1, dia) + n * 86_400_000);
  return `${f.getUTCFullYear()}-${dos(f.getUTCMonth() + 1)}-${dos(f.getUTCDate())}`;
}

// Día ISO de la semana: 1 = lunes … 7 = domingo. `fecha` = "AAAA-MM-DD".
export function diaSemanaISO(fecha: string): number {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const wd = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay(); // 0 = domingo
  return wd === 0 ? 7 : wd;
}

// ---------- Local (fecha + hora en `zona`) → instante UTC ----------

// Busca el instante UTC cuya hora local en `zona` es `fecha` `hora`
// ("AAAA-MM-DD", "HH:MM"). Robusto con horario de verano (usa `Intl`, nunca
// offset fijo). Las horas inexistentes/ambiguas convergen a la más cercana.
export function zonedDateTimeToUtc(fecha: string, hora: string, zona: string = ZONA): number {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const minutos = tiempoAMinutos(hora);
  if (!esFechaISO(fecha) || Number.isNaN(minutos)) return NaN;
  const h = Math.floor(minutos / 60);
  const mi = Math.floor(minutos % 60);

  let ts = Date.UTC(anio, mes - 1, dia, h, mi, 0); // punto de partida
  for (let i = 0; i < 3; i++) {
    const p = partesEnZona(new Date(ts), zona);
    const localComoUTC = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo);
    const objetivo = Date.UTC(anio, mes - 1, dia, h, mi, 0);
    const diferencia = objetivo - localComoUTC;
    if (diferencia === 0) break;
    ts += diferencia;
  }
  return ts;
}

export const msDe = (iso: string | null | undefined): number => (iso == null || iso === "" ? NaN : new Date(iso).getTime());
