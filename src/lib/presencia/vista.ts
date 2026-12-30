// Funciones puras de presentación de Presencia: iniciales, conteos de la lista
// en vivo, orden con alertas primero y la lista de días a guardar de un horario.
// Sin acceso a la base ni al reloj. Sin datos de afiliados.

import type { EstadoAviso, EstadoVista } from "../inasistencias/tipos";
import type { PermisoHoy } from "../permisos-horas/presencia";
import type { EstadoVivo, SesionCruda } from "./tipos";

// "María Paula Gómez" → "MG"; "ana" → "A". Primera letra del primer y del último nombre.
export function iniciales(nombre: string | null | undefined): string {
  const palabras = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  const primera = palabras[0];
  if (!primera) return "?";
  const ultima = palabras.length > 1 ? palabras[palabras.length - 1] : undefined;
  return (primera.charAt(0) + (ultima ? ultima.charAt(0) : "")).toLocaleUpperCase("es-AR");
}

export type ConteoVivo = { conectados: number; ausentes: number; conAlerta: number };

// Lo que la lista en vivo necesita de una persona para mezclar su estado con un
// aviso de hoy (`aviso_hoy`: solo si hoy trabaja y hay un aviso no cancelado).
type FilaConAviso = {
  estado: EstadoVivo;
  sesion?: SesionCruda | object | null;
  aviso_hoy?: EstadoAviso | null;
  permiso_hoy?: PermisoHoy | null;
};

// Sin conexión ahora. En un día de trabajo, "fuera de horario" con sesión es
// alguien conectado fuera de la ventana; sin sesión, alguien que todavía no empezó.
export function estaSinConexion(f: Pick<FilaConAviso, "estado" | "sesion">): boolean {
  if (f.estado === "ausente" || f.estado === "desconectado") return true;
  return f.estado === "fuera_horario" && !f.sesion;
}

// El aviso que reemplaza al estado en vivo (la persona no está conectada); null si no.
export const avisoQueReemplaza = (f: FilaConAviso): EstadoAviso | null => (f.aviso_hoy && estaSinConexion(f) ? f.aviso_hoy : null);

// El aviso que se muestra como marca chica junto a su estado en vivo (sí está conectada).
export const avisoComoMarca = (f: FilaConAviso): EstadoAviso | null => (f.aviso_hoy && !estaSinConexion(f) ? f.aviso_hoy : null);

// El permiso en curso (un aviso de hoy manda): sin conexión reemplaza al estado,
// conectada va como marca chica. Devuelven hasta qué hora, o null.
const permisoEnCurso = (f: FilaConAviso): string | null => (!f.aviso_hoy && f.permiso_hoy?.en_curso ? f.permiso_hoy.hasta : null);
export const permisoQueReemplaza = (f: FilaConAviso): string | null => (estaSinConexion(f) ? permisoEnCurso(f) : null);
export const permisoComoMarca = (f: FilaConAviso): string | null => (estaSinConexion(f) ? null : permisoEnCurso(f));

// ¿Cuenta como "ausente" en la lista en vivo? Quien avisó o está justificado no;
// una ausencia no justificada sí (mientras no esté conectada).
export function cuentaComoAusente(f: FilaConAviso): boolean {
  if (f.aviso_hoy === "aviso" || f.aviso_hoy === "justificada" || f.aviso_hoy === "vacaciones") return false;
  if (f.aviso_hoy === "no_justificada") return estaSinConexion(f);
  if (permisoEnCurso(f)) return false;
  return f.estado === "ausente";
}

export function contarVivos(
  filas: ReadonlyArray<FilaConAviso & { perfil_id: string }>,
  conAlerta: ReadonlySet<string>,
): ConteoVivo {
  let conectados = 0;
  let ausentes = 0;
  for (const f of filas) {
    if (f.estado === "conectado") conectados++;
    else if (cuentaComoAusente(f)) ausentes++;
  }
  return { conectados, ausentes, conAlerta: filas.filter((f) => conAlerta.has(f.perfil_id)).length };
}

// Las personas con alerta van primero; el resto conserva su orden. No muta la lista.
export function conAlertaPrimero<T extends { perfil_id: string }>(filas: readonly T[], conAlerta: ReadonlySet<string>): T[] {
  const con = filas.filter((f) => conAlerta.has(f.perfil_id));
  const sin = filas.filter((f) => !conAlerta.has(f.perfil_id));
  return [...con, ...sin];
}

export type TonoEtiqueta = "ok" | "neutro" | "suave" | "error" | "atencion";

export function tonoEstadoVivo(estado: EstadoVivo): TonoEtiqueta {
  switch (estado) {
    case "conectado":
      return "ok";
    case "ausente":
      return "error";
    case "fuera_horario":
    case "sin_horario":
      return "suave";
    default:
      return "neutro"; // desconectado
  }
}

// ¿Es un día cubierto por un aviso de inasistencia o por vacaciones (ya superpuesto)?
export const esAvisoDeDia = (estado: EstadoVista): estado is EstadoAviso =>
  estado === "aviso" || estado === "justificada" || estado === "no_justificada" || estado === "vacaciones";

// Tono de un aviso superpuesto: pendiente de resolver llama la atención, justificada
// y vacaciones son neutras y no justificada es un error.
export function tonoAviso(estado: EstadoAviso): TonoEtiqueta {
  switch (estado) {
    case "aviso":
      return "atencion";
    case "justificada":
    case "vacaciones":
      return "suave";
    case "no_justificada":
      return "error";
  }
}

// Sin `default`: si se suma un estado a EstadoVista, TypeScript obliga a elegir su tono.
export function tonoEstadoDia(estado: EstadoVista): TonoEtiqueta {
  switch (estado) {
    case "a_tiempo":
      return "ok";
    case "ausente":
      return "error";
    case "llegada_tarde":
    case "salida_anticipada":
    case "incompleto":
      return "atencion";
    case "en_curso":
      return "neutro";
    case "feriado":
    case "libre":
    case "sin_horario":
      return "suave";
    case "aviso":
    case "justificada":
    case "no_justificada":
    case "vacaciones":
      return tonoAviso(estado);
  }
}

// Avance de la jornada: 0–100 entero, o null si no hay minutos esperados (sin horario, sin barra).
export function progresoPct(hechos: number, esperados: number): number | null {
  if (!Number.isFinite(esperados) || esperados <= 0) return null;
  const seguros = Number.isFinite(hechos) && hechos > 0 ? hechos : 0;
  return Math.min(100, Math.round((seguros / esperados) * 100));
}

export type DiaEditable = { dia: number; activo: boolean; entrada: string; salida: string };
export type DiaAGuardar = { dia: number; entrada: string; salida: string };
export type HorarioComun = { entrada: string; salida: string };

// Días que se guardan: solo los activos. Con "mismo horario todos los días", todos
// llevan la entrada y salida comunes; si no, cada uno la suya (lo mismo que hoy).
export function diasAGuardar(dias: readonly DiaEditable[], mismoHorario: boolean, comun: HorarioComun): DiaAGuardar[] {
  return dias
    .filter((d) => d.activo)
    .map((d) => (mismoHorario ? { dia: d.dia, entrada: comun.entrada, salida: comun.salida } : { dia: d.dia, entrada: d.entrada, salida: d.salida }));
}

// ¿Todos los días activos comparten entrada y salida? (para abrir el editor con el interruptor prendido)
export function tienenMismoHorario(dias: readonly { entrada: string; salida: string }[]): boolean {
  const primero = dias[0];
  if (!primero) return true;
  return dias.every((d) => d.entrada === primero.entrada && d.salida === primero.salida);
}
