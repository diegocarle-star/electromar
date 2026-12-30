// Tipos de lo que recibe la pantalla de reportes (la página los arma).

import type { EstadoVista } from "@/lib/inasistencias/tipos";

export type FilaReporteTabla = {
  perfil_id: string;
  perfil_nombre: string;
  perfil_usuario: string;
  fecha: string;
  minutos_total: number;
  minutos_activo: number;
  minutos_inactivo: number;
  minutos_esperados: number;
  primera_vista: string | null;
  ultima_vista: string | null;
  estado: EstadoVista; // ya superpuesto con los avisos de inasistencia
  cumplimiento_pct: number | null;
  permisos?: { desde: string; hasta: string }[]; // permisos por horas aplicados
  minutos_permiso?: number;
};

export type AgregadoReporteTabla = {
  perfil_id: string;
  perfil_nombre: string;
  perfil_usuario: string;
  dias_trabajados: number;
  tardanzas: number;
  ausentes: number;
  justificadas: number; // ausencias justificadas (aparte de las ausencias)
  avisadas: number; // avisos sin resolver (aparte)
  vacaciones: number; // días de vacaciones (aparte)
  minutos_total: number;
  minutos_esperados: number;
  cumplimiento_pct: number | null;
  promedio_diario_min: number;
};

export type CeldaSemanal = {
  fecha: string;
  etiqueta: string; // "Lunes 07/12" etc
  horario: string; // ventana / Día libre / Feriado / Sin horario
  estado: string | null; // nombre visible del estado
  estadoClave?: EstadoVista | null; // para elegir el color de la etiqueta
};

export type FilaSemanal = {
  perfil_id: string;
  perfil_nombre: string;
  perfil_usuario: string;
  dias: CeldaSemanal[]; // 7, lunes..domingo
};
