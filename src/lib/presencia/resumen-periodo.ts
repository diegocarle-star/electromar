// Resumen de un período de `presencia_diaria` para /mi-jornada. Función pura.
// Un día en curso (hoy, sin terminar) no entra en las horas ni en los promedios.

import { cumplimientoPct } from "./cumplimiento";
import { esDiaEnCurso, type FilaDiariaVista } from "./materializar";

export type ResumenPeriodo = {
  dias_trabajados: number;
  tardanzas: number; // estado `llegada_tarde`
  incompletos: number; // estado `incompleto`
  salida_anticipada: number;
  ausentes: number; // estado `ausente` o `no_justificada`
  justificadas: number; // ausencias justificadas: fuera de las ausencias y del promedio
  avisadas: number; // avisos sin resolver: ídem
  vacaciones: number; // días de vacaciones: ídem
  minutos_total: number;
  minutos_esperados: number;
  cumplimiento_pct: number | null;
  promedio_diario_min: number; // minutos_total / días trabajados
  dias_con_registro: number;
};

export function resumirPeriodo(filas: FilaDiariaVista[]): ResumenPeriodo {
  let diasTrabajados = 0;
  let tardanzas = 0;
  let incompletos = 0;
  let salidaAnticipada = 0;
  let ausentes = 0;
  let justificadas = 0;
  let avisadas = 0;
  let vacaciones = 0;
  let minutosTotal = 0;
  let minutosEsperados = 0;
  for (const f of filas ?? []) {
    if (!f) continue;
    // Avisada y justificada salen de todo y se cuentan aparte (también si es hoy).
    // Las vacaciones, igual.
    if (f.estado === "vacaciones") {
      vacaciones++;
      continue;
    }
    if (f.estado === "aviso") {
      avisadas++;
      continue;
    }
    if (f.estado === "justificada") {
      justificadas++;
      continue;
    }
    if (esDiaEnCurso(f)) {
      if (f.estado === "llegada_tarde") tardanzas++; // ya llegó tarde: eso no cambia
      if (f.estado === "no_justificada") ausentes++; // la decisión ya está tomada
      continue;
    }
    // Entrar al portal a avisar no es trabajar: una no justificada no es día trabajado.
    if (f.minutos_total > 0 && f.estado !== "no_justificada") diasTrabajados++;
    if (f.estado === "llegada_tarde") tardanzas++;
    if (f.estado === "incompleto") incompletos++;
    if (f.estado === "salida_anticipada") salidaAnticipada++;
    if (f.estado === "ausente" || f.estado === "no_justificada") ausentes++;
    minutosTotal += Number.isFinite(f.minutos_total) ? f.minutos_total : 0;
    minutosEsperados += Number.isFinite(f.minutos_esperados) ? f.minutos_esperados : 0;
  }
  return {
    dias_trabajados: diasTrabajados,
    tardanzas,
    incompletos,
    salida_anticipada: salidaAnticipada,
    ausentes,
    justificadas,
    avisadas,
    vacaciones,
    minutos_total: minutosTotal,
    minutos_esperados: minutosEsperados,
    cumplimiento_pct: cumplimientoPct(minutosTotal, minutosEsperados),
    promedio_diario_min: diasTrabajados > 0 ? minutosTotal / diasTrabajados : 0,
    dias_con_registro: (filas ?? []).filter(Boolean).length,
  };
}
