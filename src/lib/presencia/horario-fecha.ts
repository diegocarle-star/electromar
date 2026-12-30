// Horario efectivo de una fecha. Función pura. Precedencia (spec
// docs/SPEC_PRESENCIA.md §6 + brief Task 3):
//   1. FERIADO GLOBAL (feriados.fecha)                → `feriado`
//   2. EXCEPCIÓN `libre`  (horario_excepciones)       → `libre`
//      EXCEPCIÓN `feriado`                            → `feriado`
//   3. EXCEPCIÓN `trabaja` (entrada/salida propias)   → `trabaja`
//   4. ASIGNACIÓN VIGENTE ESE DÍA + horario_dias      → `trabaja`
//   sin asignación vigente / sin horario_dias ese día / fecha inválida → null
//
// `valid_from` inclusivo; `valid_to` EXCLUSIVO ('[)'); null = sin fin.
// La excepción `trabaja` pisa el horario fijo con su entrada/salida (no cambia
// otros días); hereda del horario vigente, si lo hay, tolerancias y almuerzo.
// `feriados` = fechas "AAAA-MM-DD" globales. Las excepciones son por persona:
// el llamador ya filtró por perfil (si `perfil_id` viene, se ignora acá).

import type { Almuerzo, Excepcion, HorarioAsignacion, HorarioDia, HorarioDelDia } from "./tipos";
import { diaSemanaISO, esFechaISO, horaMinuto, tiempoAMinutos } from "./fechas";

// Configuración heredable del horario vigente.
type ConfigHeredada = {
  tolerancia_llegada_min: number;
  tolerancia_salida_min: number;
  almuerzo: Almuerzo | null;
};

function numero(valor: unknown, defecto = 0): number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? valor : defecto;
}

// Franja de almuerzo del horario, si está configurada y válida. Se incluye
// aunque `descontar_almuerzo` sea false (el descuento lo decide `almuerzo.descontar`).
function almuerzoDe(config: HorarioAsignacion | null): Almuerzo | null {
  if (!config) return null;
  const h = config.horario ?? {};
  const desde = config.almuerzo_desde ?? h.almuerzo_desde ?? null;
  const hasta = config.almuerzo_hasta ?? h.almuerzo_hasta ?? null;
  if (!desde || !hasta) return null;
  const desdeMin = tiempoAMinutos(desde);
  const hastaMin = tiempoAMinutos(hasta);
  if (!Number.isFinite(desdeMin) || !Number.isFinite(hastaMin) || hastaMin <= desdeMin) return null;
  const descontar = (config.descontar_almuerzo ?? h.descontar_almuerzo ?? false) === true;
  return { desde: horaMinuto(desde), hasta: horaMinuto(hasta), descontar };
}

function configHeredada(asignacion: HorarioAsignacion | null): ConfigHeredada {
  if (!asignacion) return { tolerancia_llegada_min: 0, tolerancia_salida_min: 0, almuerzo: null };
  const h = asignacion.horario ?? {};
  return {
    tolerancia_llegada_min: numero(asignacion.tolerancia_llegada_min ?? h.tolerancia_llegada_min, 0),
    tolerancia_salida_min: numero(asignacion.tolerancia_salida_min ?? h.tolerancia_salida_min, 0),
    almuerzo: almuerzoDe(asignacion),
  };
}

// ¿`asignacion` está vigente en `fecha`? valid_from inclusive; valid_to exclusivo.
function vigenteEnFecha(asignacion: HorarioAsignacion, fecha: string): boolean {
  if (!asignacion.valid_from) return false;
  if (asignacion.valid_from > fecha) return false;
  if (asignacion.valid_to == null) return true;
  return fecha < asignacion.valid_to; // valid_to EXCLUSIVO
}

function ventanaValida(entrada: string | null | undefined, salida: string | null | undefined): boolean {
  if (!entrada || !salida) return false;
  const e = tiempoAMinutos(entrada);
  const s = tiempoAMinutos(salida);
  return Number.isFinite(e) && Number.isFinite(s) && s > e;
}

export function resolverHorarioFecha(
  datos: HorarioAsignacion[],
  dias: HorarioDia[],
  excepciones: Excepcion[],
  feriados: string[],
  fecha: string,
): HorarioDelDia | null {
  if (!esFechaISO(fecha)) return null;

  const asignaciones = datos ?? [];
  const diasHorario = dias ?? [];
  const excepcionesFecha = excepciones ?? [];

  // ---------- 1. Feriado global ----------
  if ((feriados ?? []).includes(fecha)) return { tipo: "feriado" };

  // ---------- Asignación vigente ese día (se hereda si hay excepción `trabaja`) ----------
  const asignacionVigente = asignaciones.find((a) => a && vigenteEnFecha(a, fecha)) ?? null;

  // ---------- 2. Excepción `libre` / `feriado` ----------
  const excepcion = excepcionesFecha.find((e) => e && e.fecha === fecha) ?? null;
  if (excepcion) {
    if (excepcion.tipo === "libre") return { tipo: "libre" };
    if (excepcion.tipo === "feriado") return { tipo: "feriado" };

    // ---------- 3. Excepción `trabaja` ----------
    if (excepcion.tipo === "trabaja" && ventanaValida(excepcion.entrada, excepcion.salida)) {
      const heredada = configHeredada(asignacionVigente);
      return {
        tipo: "trabaja",
        entrada: horaMinuto(excepcion.entrada as string),
        salida: horaMinuto(excepcion.salida as string),
        tolerancia_llegada_min: heredada.tolerancia_llegada_min,
        tolerancia_salida_min: heredada.tolerancia_salida_min,
        almuerzo: heredada.almuerzo,
        horario_id: asignacionVigente?.horario_id ?? null,
      };
    }
    // `trabaja` inválida (sin entrada/salida o salida no posterior): se
    // trata como día sin excepción efectiva; manda la asignación vigente.
  }

  // ---------- 4. Asignación vigente ese día ----------
  if (!asignacionVigente) return null;

  const diaSemana = diaSemanaISO(fecha);
  const dia =
    diasHorario.find(
      (d) => d && Number(d.dia) === diaSemana && (d.horario_id ?? asignacionVigente.horario_id) === asignacionVigente.horario_id,
    ) ?? null;
  if (!dia) return null;
  if (!ventanaValida(dia.entrada, dia.salida)) return null;

  const heredada = configHeredada(asignacionVigente);
  return {
    tipo: "trabaja",
    entrada: horaMinuto(dia.entrada),
    salida: horaMinuto(dia.salida),
    tolerancia_llegada_min: heredada.tolerancia_llegada_min,
    tolerancia_salida_min: heredada.tolerancia_salida_min,
    almuerzo: heredada.almuerzo,
    horario_id: asignacionVigente.horario_id ?? null,
  };
}

// ---------- Validación del formulario (Task 5: /admin/horarios) ----------
//
// `validarHorarioForm(datos): string | null` — devuelve un CÓDIGO CORTO
// (nunca el mensaje; los textos visibles viven en ./textos). null = válido.
// Códigos (mismos nombres que las excepciones de la base, RPC horario_*):
//   nombre_invalido · tolerancia_invalida · almuerzo_invalido ·
//   dia_invalido · salida_no_mayor · fecha_invalida
// `nombre`: 1–80 caracteres sin espacios sobrantes. `tolerancia*`: enteros
//   ≥ 0 (minutos); se validan si vienen. `dias` (opcional): [{dia 1–7,
//   entrada, salida "HH:MM"}] sin repetidos; `salida > entrada`. `almuerzo*`
//   (opcional): `almuerzo_hasta > almuerzo_desde`, ambos o ninguno.
// `desde` (opcional; si viene no vacío): fecha de asignación "AAAA-MM-DD".

export type HorarioDiaForm = {
  dia: number; // ISO 1 = lunes … 7 = domingo
  entrada: string; // "HH:MM"
  salida: string; // "HH:MM"; salida > entrada
};

export type DatosHorarioForm = {
  nombre: string;
  toleranciaLlegadaMin?: number;
  toleranciaSalidaMin?: number;
  almuerzoDesde?: string | null; // "HH:MM"; null/"" = sin almuerzo
  almuerzoHasta?: string | null;
  descontarAlmuerzo?: boolean;
  dias?: HorarioDiaForm[]; // null = no tocar; [] = sin días
  desde?: string | null; // fecha de asignación; null/"" = no asignar
};

const LARGO_NOMBRE_HORARIO = 80;

// "HH:MM" o "HH:MM[:SS]" → minutos desde la medianoche; null si no se lee.
function minutosHora(valor: unknown): number | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  const m = tiempoAMinutos(valor.trim());
  return Number.isFinite(m) ? m : null;
}

function toleranciaValida(valor: number | undefined): boolean {
  return valor == null || (Number.isInteger(valor) && valor >= 0);
}

function validarDias(dias: HorarioDiaForm[]): string | null {
  const vistos = new Set<number>();
  for (const item of dias) {
    if (!item || typeof item !== "object") return "dia_invalido";
    const dia = item.dia;
    if (!Number.isInteger(dia) || dia < 1 || dia > 7) return "dia_invalido";
    if (vistos.has(dia)) return "dia_invalido"; // uno por día
    vistos.add(dia);

    const entrada = minutosHora(item.entrada);
    const salida = minutosHora(item.salida);
    if (entrada === null || salida === null) return "dia_invalido";
    if (salida <= entrada) return "salida_no_mayor"; // sin turnos que cruzan medianoche
  }
  return null;
}

export function validarHorarioForm(datos: DatosHorarioForm): string | null {
  const d = datos ?? ({} as DatosHorarioForm);

  // ---------- Nombre ----------
  const nombre = typeof d.nombre === "string" ? d.nombre.trim() : "";
  if (nombre === "" || nombre.length > LARGO_NOMBRE_HORARIO) return "nombre_invalido";

  // ---------- Tolerancias (minutos enteros, no negativos) ----------
  if (!toleranciaValida(d.toleranciaLlegadaMin)) return "tolerancia_invalida";
  if (!toleranciaValida(d.toleranciaSalidaMin)) return "tolerancia_invalida";

  // ---------- Almuerzo opcional ----------
  const almDesde = d.almuerzoDesde ?? null;
  const almHasta = d.almuerzoHasta ?? null;
  const hayAlmuerzo = (almDesde != null && almDesde !== "") || (almHasta != null && almHasta !== "");
  if (hayAlmuerzo) {
    if (almDesde == null || almDesde === "" || almHasta == null || almHasta === "") return "almuerzo_invalido";
    const desdeMin = minutosHora(almDesde);
    const hastaMin = minutosHora(almHasta);
    if (desdeMin === null || hastaMin === null || hastaMin <= desdeMin) return "almuerzo_invalido";
  }

  // ---------- Días (si vienen): salida > entrada, dia 1–7, sin repetidos ----------
  if (d.dias != null) {
    if (!Array.isArray(d.dias)) return "dia_invalido";
    const problemaDias = validarDias(d.dias);
    if (problemaDias) return problemaDias;
  }

  // ---------- Fecha de asignación (si viene): "AAAA-MM-DD" válida ----------
  if (d.desde != null && d.desde !== "") {
    if (typeof d.desde !== "string" || !esFechaISO(d.desde)) return "fecha_invalida";
  }

  return null;
}
