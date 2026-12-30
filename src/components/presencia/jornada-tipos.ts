// Tipos de lo que recibe /mi-jornada (la página los arma; los componentes solo los muestran).

export type DiaSemanaJornada = {
  dia: number; // ISO 1 = lunes … 7 = domingo
  entrada: string; // HH:MM
  salida: string; // HH:MM
};

export type HorarioVigenteJornada = {
  horario_id: number;
  nombre: string;
  tolerancia_llegada_min: number;
  tolerancia_salida_min: number;
  almuerzo_desde: string | null; // HH:MM
  almuerzo_hasta: string | null;
  descontar_almuerzo: boolean;
  dias: DiaSemanaJornada[]; // días del horario, ordenados
};

export type AsignacionJornada = {
  horario_id: number;
  horario_nombre: string;
  valid_from: string; // YYYY-MM-DD inclusive
  valid_to_inclusivo: string | null; // YYYY-MM-DD; null = sin fin (ya restado el exclusivo)
  vigente: boolean;
};

export type TipoExcepcionJornada = "trabaja" | "libre" | "feriado";

export type ExcepcionJornada = {
  fecha: string; // YYYY-MM-DD
  tipo: TipoExcepcionJornada;
  entrada: string | null; // HH:MM si tipo = trabaja
  salida: string | null;
};
