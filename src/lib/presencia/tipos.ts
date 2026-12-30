// Tipos compartidos de Presencia. Funciones puras en src/lib/presencia;
// los datos crudos llegan como objetos planos desde las RPC (nunca se escribe
// en la base desde acá). Zona horaria siempre America/Argentina/Buenos_Aires.
//
// Convención de nombres: lo que viene de la base usa snake_case (presencia_*,
// horarios, horario_dias, horario_asignaciones); lo que producen estas
// funciones usa camelCase.

// ---------- Sesiones ----------

// Una sesión de presencia cruda (public.presencia_sesiones; también lo que
// devuelven presencia_lista / presencia_mi_estado). Fechas ISO 8601 (UTC).
export type SesionCruda = {
  id?: number;
  perfil_id?: string;
  started_at: string; // inicio (reloj del servidor)
  ended_at: string | null; // fin; null = abierta
  last_heartbeat_at?: string | null; // último latido recibido
  last_visible_at?: string | null; // último latido con pestaña visible
  active_seconds?: number;
  inactive_seconds?: number;
  ip?: string | null;
  ciudad?: string | null;
  provincia?: string | null;
  pais?: string | null;
  lat?: number | null;
  lng?: number | null;
  fuente?: "gps" | "ip" | "ninguna";
};

// Un intervalo de tiempo [inicio, fin) con fechas ISO 8601. `inicio`/`fin`.
export type Intervalo = {
  inicio: string; // ISO timestamptz
  fin: string; // ISO timestamptz
};

// Un pedazo de sesión recortado a un día calendario de Argentina
// (cortarPorDia parte en cada medianoche; los solapados se fusionan).
export type SesionDia = Intervalo & {
  fecha: string; // día de Argentina, YYYY-MM-DD
  minutos: number; // duración en minutos (fin − inicio)
};

// ---------- Horarios ----------

// Una ventana del horario (public.horario_dias). dia ISO 1–7 (lunes..domingo);
// entrada/salida time; salida > entrada; sin cruzar medianoche. "HH:MM"
// (Postgres puede devolver "HH:MM:SS").
export type HorarioDia = {
  horario_id?: number;
  dia: number; // 1 = lunes … 7 = domingo
  entrada: string;
  salida: string;
};

// Configuración de un horario (public.horarios). Todo lo que no figura en
// HorarioDia: tolerancias y almuerzo.
export type HorarioConfig = {
  id?: number;
  nombre?: string;
  tolerancia_llegada_min?: number; // minutos; no reduce minutos esperados
  tolerancia_salida_min?: number; // minutos; no reduce minutos esperados
  almuerzo_desde?: string | null; // time; null = sin almuerzo
  almuerzo_hasta?: string | null; // time; exige almuerzo_desde y ser posterior
  descontar_almuerzo?: boolean; // si se resta el solapamiento real con la franja
  archivado_en?: string | null;
};

// Una asignación de horario con historial (public.horario_asignaciones).
// valid_from inclusivo; valid_to EXCLUSIVO ('[)'); null = sin fin. Una sola
// vigente por persona. `horario` (y los campos aplanados) son opcionales:
// se usan si el llamador los trajo junto; si no, tolerancias 0 y sin almuerzo.
export type HorarioAsignacion = {
  perfil_id?: string;
  horario_id: number;
  valid_from: string; // YYYY-MM-DD
  valid_to: string | null; // YYYY-MM-DD; exclusivo; null = sin fin
  horario?: HorarioConfig | null;
  tolerancia_llegada_min?: number;
  tolerancia_salida_min?: number;
  almuerzo_desde?: string | null;
  almuerzo_hasta?: string | null;
  descontar_almuerzo?: boolean;
};

// Excepción por persona y fecha (public.horario_excepciones).
// tipo trabaja|libre|feriado. `trabaja` exige entrada/salida con salida > entrada.
export type Excepcion = {
  perfil_id?: string;
  fecha: string; // YYYY-MM-DD
  tipo: "trabaja" | "libre" | "feriado";
  entrada?: string | null; // time; solo si tipo = trabaja
  salida?: string | null; // time; solo si tipo = trabaja; salida > entrada
};

// Franja de almuerzo. `desde`/`hasta` time del día; `descontar` = se descuenta
// solo el solapamiento real con las sesiones (sin `descontar` no se resta nada).
export type Almuerzo = {
  desde: string; // HH:MM
  hasta: string; // HH:MM; exige hasta > desde
  descontar: boolean; // horarios.descontar_almuerzo
};

// El horario efectivo de un día (resolverHorarioFecha).
//   - `trabaja`: ventana del día + tolerancias + almuerzo del horario vigente;
//   - `libre`: día libre por excepción; no hay ventana;
//   - `feriado`: feriado global o excepción; no hay ventana.
// null = sin horario ese día. Nunca ausente.
export type HorarioDelDia =
  | {
      tipo: "trabaja";
      entrada: string; // HH:MM
      salida: string; // HH:MM; salida > entrada
      tolerancia_llegada_min: number;
      tolerancia_salida_min: number;
      almuerzo: Almuerzo | null;
      horario_id: number | null;
    }
  | { tipo: "libre" }
  | { tipo: "feriado" };

// ---------- Estados ----------

// Estado del día (presencia_diaria.estado). Prioridad:
// feriado > libre > sin_horario > ausente > llegada_tarde > salida_anticipada
// > incompleto > a_tiempo. `en_curso` solo existe para hoy (estadoDelDiaEnCurso).
export type EstadoDia =
  | "feriado"
  | "libre"
  | "sin_horario"
  | "ausente"
  | "llegada_tarde"
  | "salida_anticipada"
  | "incompleto"
  | "a_tiempo"
  // Solo "hoy", mientras el día no terminó: todavía no se puede juzgar.
  | "en_curso";

// Estado en vivo (lista /presencia + /mi-jornada).
export type EstadoVivo =
  | "conectado" // latido ≤120 s, aunque tenga el portal minimizado
  | "desconectado" // latido >120 s o sesión cerrada
  | "fuera_horario" // conectado pero fuera de la ventana con tolerancias
  | "sin_horario" // sin horario ese día; nunca ausente
  | "ausente"; // en horario, sin sesión que solape la ventana

// Datos de un día para `estadoDelDia`. `minutos_total` = minutos conectados
// (menos almuerzo real si corresponde); `minutos_esperados` = ventana del día
// (menos la franja si se descuenta); `primera_vista`/`ultima_vista` ISO.
export type DatosDia = {
  horario: HorarioDelDia | null; // resolverHorarioFecha(...); null = sin horario
  minutos_total: number;
  minutos_esperados: number;
  primera_vista: string | null;
  ultima_vista: string | null;
  feriado?: boolean; // feriado global o excepción `feriado`
  libre?: boolean; // excepción `libre`
};
