import "server-only";

// Lo que quedó de los "reportes" de un solo envío. Las listas y el contador
// ahora están en lib/consultas.ts (cada reporte es la cabecera de una consulta).

export const ESTADOS = ["abierto", "en_curso", "resuelto"] as const;
export type EstadoReporte = (typeof ESTADOS)[number];

const FORMATO_FECHA = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Argentina/Buenos_Aires",
});

export const formatearFecha = (iso: string) => FORMATO_FECHA.format(new Date(iso));
