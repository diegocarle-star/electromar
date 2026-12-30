// Filtros de la lista en vivo de /presencia. Funciones puras.

import type { FilaViva } from "@/lib/presencia/alertas";
// Ruta relativa: así la prueba de Node puede importar este archivo sin el alias @/.
import { cuentaComoAusente } from "../../lib/presencia/vista";

export type FiltroVivo =
  | "todos"
  | "alertas"
  | "conectados"
  | "ausentes"
  | "desconectados"
  | "fuera_horario"
  | "sin_horario";

// Las 3 tarjetas de arriba (cada una filtra) y los chips chicos de abajo.
export const FILTROS_TARJETA: FiltroVivo[] = ["conectados", "ausentes", "alertas"];
export const FILTROS_CHIP: FiltroVivo[] = ["desconectados", "fuera_horario", "sin_horario", "todos"];

export function filtrarFilas(filas: FilaViva[], filtro: FiltroVivo, conAlerta: ReadonlySet<string>): FilaViva[] {
  if (filtro === "todos") return filas;
  return filas.filter((f) => {
    switch (filtro) {
      case "alertas":
        return conAlerta.has(f.perfil_id);
      case "conectados":
        return f.estado === "conectado";
      case "ausentes":
        return cuentaComoAusente(f); // quien avisó o está justificado no cuenta
      case "desconectados":
        return f.estado === "desconectado";
      case "fuera_horario":
        return f.estado === "fuera_horario";
      case "sin_horario":
        return f.estado === "sin_horario";
      default:
        return true;
    }
  });
}
