// Registro de permisos por persona y mes: función pura. Las horas son las
// pedidas (hasta − desde) de los aprobados; los cancelados no cuentan.
import { rangoDelMes } from "../inasistencias/dias";
import { tiempoAMinutos } from "../presencia/fechas";
import type { EstadoPermiso, TramoPermiso } from "./tipos";

export type PermisoParaRegistro = TramoPermiso & {
  perfilId: string;
  perfilNombre: string | null;
  fecha: string;
  estado: EstadoPermiso;
};

export type FilaRegistroPermisos = {
  perfilId: string;
  nombre: string;
  aprobados: number;
  minutos: number; // solo de los aprobados
  pendientes: number;
  rechazados: number;
};

const COLUMNA = { aprobado: "aprobados", pendiente: "pendientes", rechazado: "rechazados" } as const;

export function registroPermisosDelMes(permisos: readonly PermisoParaRegistro[], mes: string): FilaRegistroPermisos[] {
  const rango = rangoDelMes(mes);
  if (!rango) return [];
  const filas = new Map<string, FilaRegistroPermisos>();
  for (const p of permisos) {
    if (p.estado === "cancelado" || p.fecha < rango.desde || p.fecha > rango.hasta) continue;
    const fila = filas.get(p.perfilId) ?? {
      perfilId: p.perfilId,
      nombre: p.perfilNombre ?? "Sin nombre",
      aprobados: 0,
      minutos: 0,
      pendientes: 0,
      rechazados: 0,
    };
    fila[COLUMNA[p.estado]] += 1;
    if (p.estado === "aprobado") fila.minutos += tiempoAMinutos(p.hasta) - tiempoAMinutos(p.desde);
    filas.set(p.perfilId, fila);
  }
  return [...filas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
