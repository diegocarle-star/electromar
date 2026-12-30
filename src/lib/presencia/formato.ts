// Fechas y horas como se muestran en pantalla (hora de Argentina, 24 h).

const FORMATO_INSTANTE = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function instanteVisible(iso: string | null | undefined, vacio = "—"): string {
  if (!iso) return vacio;
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? vacio : FORMATO_INSTANTE.format(instante);
}

// "2026-12-08" → "08/12/2026".
export function fechaVisible(fecha: string): string {
  const partes = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(fecha);
  return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : fecha;
}

// Celda de CSV con `;`. Un texto que empieza como fórmula lleva un apóstrofo
// para que Excel no lo ejecute.
export function celdaCsv(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") return String(valor);
  const texto = /^[=+@\t\r-]/.test(valor) ? `'${valor}` : valor;
  return /[";\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

// Minutos como "6 h 10 min", "6 h" o "45 min". Siempre enteros: nunca decimales.
export function duracionMinutos(minutos: number | null | undefined, vacio = "—"): string {
  if (minutos == null || !Number.isFinite(minutos)) return vacio;
  const total = Math.max(0, Math.round(minutos));
  const horas = Math.floor(total / 60);
  const resto = total % 60;
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas} h` : `${horas} h ${resto} min`;
}

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

// "2026-12-08" → "mar 08/12" (el día de la semana sale de la fecha, sin zona horaria).
export function fechaCorta(fecha: string): string {
  const partes = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(fecha);
  if (!partes) return fecha;
  const [, anio, mes, dia] = partes;
  const diaSemana = new Date(Date.UTC(Number(anio), Number(mes) - 1, Number(dia))).getUTCDay();
  return `${DIAS_CORTOS[diaSemana]} ${dia}/${mes}`;
}

const FORMATO_HORA = new Intl.DateTimeFormat("es-AR", {
  timeZone: "America/Argentina/Buenos_Aires",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// ISO → "08:58" en hora de Argentina (sin fecha).
export function horaVisible(iso: string | null | undefined, vacio = "—"): string {
  if (!iso) return vacio;
  const instante = new Date(iso);
  return Number.isNaN(instante.getTime()) ? vacio : FORMATO_HORA.format(instante);
}
