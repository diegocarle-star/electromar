import { diasEntre } from "@/lib/inasistencias/dias";
import { fechaCorta } from "@/lib/novedades/fechas";

// "21/12/2026" o "21/12/2026 al 23/12/2026" (siempre DD/MM/AAAA).
export const rangoTexto = (desde: string, hasta: string): string =>
  desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;

export const cantidadDias = (desde: string, hasta: string): number => diasEntre(desde, hasta) + 1;
