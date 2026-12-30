// Textos visibles de Presencia, todos juntos para poder cambiarlos fácil.
// Voseo rioplatense. Sin "server-only": los usan también componentes del navegador.
// Sin datos de afiliados; sin PII.

import { ETIQUETA_DIA_CUBIERTO } from "../inasistencias/textos";
import type { EstadoVista } from "../inasistencias/tipos";
import type { EstadoDia, EstadoVivo } from "./tipos";

export const NOMBRE_ESTADO_DIA: Record<EstadoDia, string> = {
  feriado: "Feriado",
  libre: "Día libre",
  sin_horario: "Sin horario",
  ausente: "Ausente",
  llegada_tarde: "Llegada tarde",
  salida_anticipada: "Salida anticipada",
  incompleto: "Incompleto",
  a_tiempo: "A tiempo",
  en_curso: "En curso",
};

// Un día de Presencia ya superpuesto con un aviso de inasistencia (lo que se ve
// y se exporta). Record completo: si se suma un estado, TypeScript lo exige acá.
export const NOMBRE_ESTADO_VISTA: Record<EstadoVista, string> = { ...NOMBRE_ESTADO_DIA, ...ETIQUETA_DIA_CUBIERTO };

export const NOMBRE_ESTADO_VIVO: Record<EstadoVivo, string> = {
  conectado: "Conectado",
  desconectado: "Desconectado",
  fuera_horario: "Fuera de horario",
  sin_horario: "Sin horario",
  ausente: "Ausente hoy",
};

// Alertas en vivo (/presencia, spec §6 P0 — Alertas). En rojo dentro de la
// misma tabla; sin push/email/cron. Nunca solo color: etiqueta legible + nombre.
export const TEXTOS_ALERTAS = {
  a1: "A1 · No se conectó",
  a2: "A2 · Desconectado en horario",
  tituloA1: "No se conectó",
  tituloA2: "Desconectado en horario",
  conAlerta: "con alerta",
  conAlertas: "con alertas",
  sinAlertas: "Sin alertas por ahora.",
} as const;

// Lista en vivo /presencia. Sin datos de afiliados. Voseo.
export const TEXTOS_VIVA = {
  titulo: "Presencia",
  bajada: "Quién está conectado, dónde, con qué horario, y las alertas en vivo. Se refresca sola.",
  refrescar: "Actualizar",
  actualizando: "Actualizando…",
  sinPersonas: "No hay personas activas para mostrar.",
  sinArea: "Sin área",
  sinDatos: "—",
  errorActualizar: "No se pudo actualizar la lista. Se reintenta sola.",
  errorCarga: "No se pudo cargar la lista. Se reintenta sola.",
  horaConexion: "Hora de conexión",
  tiempoConectado: "Tiempo conectado",
  horarioDelDia: "Horario del día",
  columnaNombre: "Persona",
  columnaArea: "Área",
  columnaEstado: "Estado",
  columnaAlertas: "Alertas",
  columnaUbicacion: "Ubicación",
  filtrosTitulo: "Otros filtros",
  verReportes: "Ver reportes",
  desde: "Desde",
  cifras: { conectados: "Conectados", ausentes: "Ausentes", alertas: "Con alerta" },
  cifrasTitulo: "Resumen de ahora",
  filtros: {
    todos: "Todos",
    alertas: "Con alerta",
    conectados: "Conectados",
    ausentes: "Ausentes",
    desconectados: "Desconectados",
    fuera_horario: "Fuera de horario",
    sin_horario: "Sin horario",
  } as Record<string, string>,
  horarioDiaLibre: "Día libre",
  horarioFeriado: "Feriado",
  horarioSinHorario: "Sin horario",
  conteoTotal: (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`,
  conteoConectados: (n: number) => `${n} conectadas`,
  conteoAusentes: (n: number) => `${n} ausentes`,
  conteoFueraHorario: (n: number) => `${n} fuera de horario`,
  conteoSinHorario: (n: number) => `${n} sin horario`,
  conteoAlertas: (n: number) => `${n} con alerta`,
  conteoA1: (n: number) => `${n} A1`,
  conteoA2: (n: number) => `${n} A2`,
} as const;

// Mapa en vivo /presencia. Un pin por conectado. Sin datos de afiliados.
export const TEXTOS_MAPA = {
  titulo: "Mapa",
  bajada: "Un pin por conectado. Ubicación GPS = punto exacto; Ubicación por IP = centro de la ciudad.",
  conteo: (n: number) => `${n} ${n === 1 ? "pin" : "pines"}`,
  sinPines: "No hay ubicaciones para mostrar en el mapa todavía.",
  sinPinesTitulo: "Todavía no hay ubicaciones",
  sinPinesDetalle: "Cuando alguien se conecte con ubicación, va a aparecer acá.",
  cargando: "Cargando mapa…",
  errorCarga: "No se pudo actualizar el mapa. Se reintenta sola.",
  errorMapa: "No se pudo cargar el mapa. El resto de la lista sigue funcionando.",
  atribucion:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
} as const;

// /mi-jornada. Solo datos propios. Voseo. Sin PII extra.
export const TEXTOS_MI_JORNADA = {
  titulo: "Mi jornada",
  bajada: "Tu horario, tu estado de hoy y cómo venís estos días.",
  estadoActual: "Estado actual",
  horarioVigente: "Horario vigente",
  horarioHoy: "Tu horario de hoy",
  diasSemana: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
  sinHorarioAsignado: "No tenés un horario asignado.",
  sinHorarioHoy: "No tenés un horario cargado para hoy.",
  horarioLibre: "Día libre",
  horarioFeriado: "Feriado",
  toleranciaLlegada: "Tolerancia de llegada",
  toleranciaSalida: "Tolerancia de salida",
  almuerzo: "Almuerzo",
  almuerzoSi: "Se descuenta el solapamiento real.",
  almuerzoNo: "No se descuenta.",
  almuerzoSinFranja: "Sin franja de almuerzo.",
  minutos: (n: number) => `${n} min`,
  historialAsignaciones: "Historial de asignaciones",
  sinAsignaciones: "Todavía no tenés asignaciones de horario.",
  vigente: "Vigente",
  hasta: "Hasta",
  sinFin: "sin fecha de fin",
  desde: "Desde",
  horarioLabel: "Horario",
  excepciones: "Excepciones",
  sinExcepciones: "No tenés excepciones cargadas.",
  fecha: "Fecha",
  tipo: "Tipo",
  dia: "Día",
  entrada: "Entrada",
  salida: "Salida",
  entradaSalida: "Entrada–salida",
  tiposExcepcion: { trabaja: "Trabaja", libre: "Día libre", feriado: "Feriado" } as Record<string, string>,
  diaDeHoy: "Tu día de hoy",
  sinDiaHoy: "Todavía no hay registro de hoy.",
  estadoDia: "Estado",
  minutosTotal: "Minutos conectados",
  minutosEsperados: "Minutos esperados",
  minutosActivo: "Minutos activos",
  minutosInactivo: "Minutos inactivos",
  cumplimiento: "Cumplimiento",
  primeraVista: "Primera vista",
  ultimaVista: "Última vista",
  sinDatos: "—",
  historico: "Tu histórico",
  periodos: { 30: "Últimos 30 días", 90: "Últimos 90 días" } as Record<number, string>,
  diasTrabajados: "Días trabajados",
  tardanzas: "Tardanzas",
  incompletos: "Incompletos",
  salidaAnticipada: "Salida anticipada",
  ausentes: "Ausentes",
  minutosConectados: "Minutos conectados",
  minutosEsperadosTotal: "Minutos esperados",
  promedioDiario: "Promedio por día trabajado",
  detalleTitulo: "Día a día",
  verDetalle: "Últimos días",
  badgeTardanza: "Llegada tarde",
  badgeIncompleto: "Incompleto",
  badgeSalidaAnticipada: "Salida anticipada",
  badgeEnCurso: "En curso",
  hoy: "Hoy",
  entradaHoy: "Entrada",
  ultimaActividad: "Última actividad",
  ultimosDias: "Últimos 7 días",
  sinRegistro: "Sin registro",
  libreCorto: "Libre",
  noTrabaja: "no trabaja",
  ausencias: "Ausencias",
  horas: "Horas",
  progresoHoy: "Avance de tu jornada de hoy",
  historicoPeriodos: "Período del histórico",
  cantidadAsignaciones: (n: number) => `${n} ${n === 1 ? "asignación" : "asignaciones"}`,
  cantidadExcepciones: (n: number) => `${n} ${n === 1 ? "excepción" : "excepciones"}`,
  horasDe: (hechos: string, esperadas: string) => `${hechos} de ${esperadas}`,
} as const;

// L M M J V S D (lunes = 1). Cada botón o casillero lleva además el nombre completo en voz.
export const INICIALES_DIA = ["L", "M", "M", "J", "V", "S", "D"] as const;

export const TEXTOS = {
  // Aviso de privacidad (v2, 15/12: GPS obligatorio 24/7 y retención permanente).
  avisoPrivacidad:
    "Para usar el portal es obligatorio habilitar la ubicación del navegador. El portal registra tus horarios de conexión, tu dirección IP, tu ciudad aproximada y tu ubicación GPS cada vez que lo usás, también fuera de tu jornada, de forma permanente. Lo ven los administradores y vos podés ver lo tuyo.",
  avisoPrivacidadResumen:
    "Para usar el portal es obligatorio habilitar la ubicación. Se registran tus horarios de conexión y tu ubicación de forma permanente.",
  avisoPrivacidadVer: "Ver qué se guarda",
  avisoPrivacidadOcultar: "Ocultar",
  avisoPrivacidadAcepto: "Acepto",
  avisoPrivacidadDetalle:
    "No hay screenshots, ni grabación de pantalla, ni seguimiento de mouse o teclado.",

  // Estados en vivo.
  fueraHorario: "Fuera de horario",
  sinHorario: "Sin horario",
  ausenteHoy: "Ausente hoy",

  // Cumplimiento.
  cumplimientoSinEsperado: "—", // sin minutos esperados → sin porcentaje
  cumplimientoPct: (pct: number | null) => (pct == null ? "—" : `${pct} %`),

  // Ubicación.
  ubicacionPorIp: "Ubicación por IP",
  ubicacionPorGps: "Ubicación GPS",
  sinUbicacion: "Sin ubicación",

  // Mensajes cortos.
  sinDatos: "No hay nada para mostrar todavía.",
  diaLibre: "Día libre",
  feriado: "Feriado",
} as const;

// Alias corto.
export const NOMBRE_ESTADO = NOMBRE_ESTADO_DIA;

// ---------- Horarios (/admin/horarios, Task 5) ----------
// Códigos CORTOS devueltos por las Server Actions `horario_*` / `feriado_*`
// (validación propia + excepciones de la base); acá va el texto visible.
// Sin datos de afiliados ni PII. Voseo rioplatense.
export const ERRORES_HORARIOS: Record<string, string> = {
  nombre_invalido: "Poné un nombre de hasta 80 caracteres.",
  tolerancia_invalida: "Las tolerancias son minutos enteros, no pueden ser negativas.",
  almuerzo_invalido: "El almuerzo va completo (inicio y fin) con fin posterior a inicio; hora válida.",
  dia_invalido: "Cada día necesita día 1–7, entrada y salida válidas, sin repetir; revisá los días.",
  salida_no_mayor: "La salida tiene que ser posterior a la entrada.",
  fecha_invalida: "La fecha no es válida: usá una fecha real.",
  entrada_salida_invalida: "La excepción de trabajo necesita entrada y salida válidas.",
  tipo_invalido: "El tipo de excepción no es válido.",
  perfil_invalido: "Elegí una persona válida.",
  horario_invalido: "Elegí un horario válido.",
  horario_no_encontrado: "El horario no existe.",
  sin_perfiles: "Elegí al menos una persona o un área.",
  area_invalida: "Elegí un área válida.",
  asignacion_no_encontrada: "No se encontró esa asignación.",
  horario_asignacion_solapada: "Ya hay una asignación que se pisa con esas fechas.",
  no_autorizado: "No tenés permiso para esto.",
  error: "No se pudo completar la operación. Probá de nuevo.",
};

export const TEXTOS_HORARIOS = {
  nombre: "Horarios",
  bajada: "Creá horarios, asignálos a personas o áreas desde una fecha, y cargá excepciones y feriados.",
  pestanas: { horarios: "Horarios", excepciones: "Excepciones", feriados: "Feriados" },
  diasSemana: ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"],
  tiposExcepcion: { trabaja: "Trabaja", libre: "Día libre", feriado: "Feriado" },
  sinHorarios: "Todavía no hay horarios.",
  sinAsignaciones: "No hay asignaciones.",
  sinExcepciones: "No hay excepciones cargadas.",
  sinFeriados: "No hay feriados cargados.",
  vigenteSinFin: "Sin fin",
} as const;

// ---------- Puerta de ubicación obligatoria (15/12) ----------
export const TEXTOS_PUERTA_GPS = {
  verificandoTitulo: "Verificando tu ubicación…",
  verificandoBajada:
    "Para usar el portal es obligatorio habilitar la ubicación. Si tu navegador muestra un cartel arriba, tocá «Permitir al visitar el sitio».",
  requiereTitulo: "Habilitá tu ubicación para entrar al portal",
  requiereBajada:
    "El portal requiere tu ubicación activa para poder trabajar. Cuando elijas «Permitir al visitar el sitio», después se actualiza sola sin volver a pedir autorización.",
  bloqueadoTitulo: "La ubicación está bloqueada en tu navegador",
  bloqueadoBajada: "Para usar el portal tenés que habilitar el permiso de ubicación en este sitio:",
  pasosBloqueado: [
    "Tocá el ícono de configuración o candado a la izquierda de la dirección web.",
    "En «Ubicación», cambiá el permiso a «Permitir».",
    "Volvé acá y tocá «Ya la habilité, reintentar».",
  ],
  noDisponibleTitulo: "No pudimos detectar tu ubicación",
  noDisponibleBajada:
    "Este dispositivo no devolvió coordenadas al navegador. Revisá que los servicios de ubicación estén encendidos:",
  timeoutTitulo: "La ubicación tardó demasiado en responder",
  timeoutBajada:
    "No recibimos respuesta del servicio de ubicación a tiempo. Revisá que la ubicación del equipo esté activa y volvé a intentar:",
  pasosDispositivo: [
    "En Windows: abrí Configuración → Privacidad y seguridad → Ubicación y activá «Servicios de ubicación» y el acceso para aplicaciones de escritorio.",
    "En celular: encendé la ubicación / GPS del equipo y verificá los permisos del navegador.",
    "Cuando esté activo, tocá «Reintentar».",
  ],
  notaPrivacidad:
    "El portal registra tu ubicación y tus horarios de conexión de forma permanente. No hay screenshots ni seguimiento de mouse o teclado.",
  botonActivar: "Habilitar ubicación",
  botonReintentar: "Reintentar",
  botonReintentarBloqueado: "Ya la habilité, reintentar",
  botonSalir: "Salir",
} as const;
