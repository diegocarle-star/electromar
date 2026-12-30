// Padrón de Coberturas especiales, del lado de la pantalla: funciones puras
// (sin base ni red), probadas en pruebas/coberturas. Sin "server-only" y solo
// con imports relativos: las usan el servidor y los componentes del navegador.
//
// Regla de privacidad: una FilaPadron NUNCA lleva el nombre real ni el DNI de un
// afiliado confidencial, solo su código (nombreVisible). Se arma en el
// servidor, así el nombre ni siquiera viaja al navegador.
import { diasRestantes, estadoCronicidad, vencimientoFormulario } from "./cronicidad";
import { enteSinCompletar } from "./ente-entidad";
import { fechaCorta, nombreVisible } from "./formato";
import {
  NOMBRE_CIRCUITO,
  NOMBRE_ESTADO_CRONICIDAD,
  NOMBRE_PROGRAMA,
  TEXTOS,
  type Circuito,
  type EstadoCronicidad,
  type Programa,
} from "./textos";

// --- formulario vigente ---
// El vigente es el de fecha más alta; a igual fecha, el de mayor id. Espejo de
// la vista cob_formulario_vigente de la base.
export type FormularioHistorial = { id: number; fecha: string };

export function ordenarFormularios<T extends FormularioHistorial>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id);
}

export const formularioVigente = <T extends FormularioHistorial>(lista: readonly T[]): T | null =>
  ordenarFormularios(lista)[0] ?? null;

// ¿La fecha que se va a cargar es anterior a la del vigente? (Se carga igual,
// pero no pasa a ser el vigente: la pantalla lo avisa.)
export function esAnteriorAlVigente(fecha: string, lista: readonly FormularioHistorial[]): boolean {
  const vigente = formularioVigente(lista);
  return vigente !== null && fecha < vigente.fecha;
}

// --- filas del padrón ---
export type AfiliadoBase = {
  id: number;
  dni: string;
  apellidoNombre: string;
  esConfidencial: boolean;
  codigoConfidencial: string | null;
  // La obra social anterior es un dato histórico: las pantallas ya no la leen. Se acepta por compatibilidad.
  obraSocialId?: number | null;
  ente?: string | null;
  entidad?: string | null;
  circuito: Circuito;
  activo: boolean;
  formularioSinFecha: boolean;
};

export type FilaPadron = {
  id: number;
  dni: string | null; // null si es confidencial: su DNI solo está en la ficha
  nombre: string; // ya resuelto: el código si es confidencial
  esConfidencial: boolean;
  // Dato histórico (la obra social anterior): las pantallas muestran ente y entidad.
  obraSocialId: number | null;
  obraSocial: string | null;
  ente: string | null;
  entidad: string | null;
  circuito: Circuito;
  activo: boolean;
  programas: Programa[];
  fechaFormulario: string | null;
  vence: string | null;
  diasRestantes: number | null;
  estado: EstadoCronicidad;
  // Tiene un formulario enviado que espera la decisión del médico.
  pendiente: boolean;
};

export function armarFilaPadron(
  a: AfiliadoBase,
  extra: { obraSocial?: string | null; programas: Programa[]; fechaFormulario: string | null; pendiente?: boolean },
  hoy: string,
): FilaPadron {
  const fecha = extra.fechaFormulario;
  return {
    id: a.id,
    dni: a.esConfidencial ? null : a.dni,
    nombre: nombreVisible(a),
    esConfidencial: a.esConfidencial,
    obraSocialId: a.obraSocialId ?? null,
    obraSocial: extra.obraSocial ?? null,
    ente: a.ente ?? null,
    entidad: a.entidad ?? null,
    circuito: a.circuito,
    activo: a.activo,
    programas: extra.programas,
    fechaFormulario: fecha,
    vence: fecha ? vencimientoFormulario(fecha) : null,
    diasRestantes: diasRestantes(fecha, hoy),
    estado: estadoCronicidad(fecha, hoy, a.formularioSinFecha),
    pendiente: extra.pendiente === true,
  };
}

// Cuánto falta (o cuánto hace que venció) para mostrar al lado del estado.
// Sin fecha de formulario, nada.
export function textoVencimiento(fila: Pick<FilaPadron, "estado" | "diasRestantes" | "vence">): string {
  if (fila.diasRestantes === null || fila.vence === null) return "";
  if (fila.estado === "vencido") return TEXTOS.vencioHace(-fila.diasRestantes);
  if (fila.estado === "por_vencer") return TEXTOS.venceEn(fila.diasRestantes);
  return TEXTOS.venceElDia(fechaCorta(fila.vence));
}

// --- filtros ---
export type FiltrosPadron = {
  texto: string;
  programa: Programa | "";
  // Ya no se ofrece en pantalla (la obra social quedó como dato histórico); se conserva el criterio.
  obraSocialId: number | "";
  ente: string;
  entidad: string;
  // "Ente sin completar": tienen entidad (OSMITA) pero falta elegir el ente.
  enteSinCompletar: boolean;
  circuito: Circuito | "";
  estado: EstadoCronicidad | "";
  verInactivos: boolean;
};

export const FILTROS_VACIOS: FiltrosPadron = {
  texto: "",
  programa: "",
  obraSocialId: "",
  ente: "",
  entidad: "",
  enteSinCompletar: false,
  circuito: "",
  estado: "",
  verInactivos: false,
};

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Busca por DNI (con o sin puntos) y por nombre visible (o código). Un
// confidencial no tiene DNI en la fila: se lo busca solo por código.
function coincideTexto(fila: FilaPadron, texto: string): boolean {
  const buscado = sinTildes(texto.trim());
  if (buscado === "") return true;
  const soloDigitos = buscado.replace(/[.\s]/g, "");
  if (/^\d+$/.test(soloDigitos) && fila.dni?.includes(soloDigitos)) return true;
  return sinTildes(fila.nombre).includes(buscado);
}

export function filtrarPadron(filas: readonly FilaPadron[], f: FiltrosPadron): FilaPadron[] {
  return filas.filter(
    (fila) =>
      (f.verInactivos || fila.activo) &&
      coincideTexto(fila, f.texto) &&
      (f.programa === "" || fila.programas.includes(f.programa)) &&
      (f.obraSocialId === "" || fila.obraSocialId === f.obraSocialId) &&
      (f.ente === "" || fila.ente === f.ente) &&
      (f.entidad === "" || fila.entidad === f.entidad) &&
      (!f.enteSinCompletar || enteSinCompletar(fila.ente, fila.entidad)) &&
      (f.circuito === "" || fila.circuito === f.circuito) &&
      (f.estado === "" || fila.estado === f.estado),
  );
}

// Cuántos aparecen en "Ente sin completar" (los de baja, solo si se los está viendo).
export function contarEnteSinCompletar(filas: readonly FilaPadron[], verInactivos: boolean): number {
  return filas.filter((f) => (verInactivos || f.activo) && enteSinCompletar(f.ente, f.entidad)).length;
}

export function contarPorEstado(filas: readonly FilaPadron[]): Record<EstadoCronicidad, number> {
  const conteo: Record<EstadoCronicidad, number> = { vigente: 0, por_vencer: 0, vencido: 0, sin_dato: 0, sin_formulario: 0 };
  for (const fila of filas) conteo[fila.estado] += 1;
  return conteo;
}

// --- bandeja de vencimientos (solo afiliados activos) ---
export type Bandeja = {
  vencidos: FilaPadron[];
  porVencer: FilaPadron[];
  sinDato: FilaPadron[];
  sinFormulario: FilaPadron[];
};

const porUrgencia = (a: FilaPadron, b: FilaPadron) =>
  (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0) || a.nombre.localeCompare(b.nombre, "es");
const porNombre = (a: FilaPadron, b: FilaPadron) => a.nombre.localeCompare(b.nombre, "es");

export function armarBandeja(filas: readonly FilaPadron[]): Bandeja {
  const activas = filas.filter((f) => f.activo);
  const de = (estado: EstadoCronicidad) => activas.filter((f) => f.estado === estado);
  return {
    vencidos: de("vencido").sort(porUrgencia),
    porVencer: de("por_vencer").sort(porUrgencia),
    sinDato: de("sin_dato").sort(porNombre),
    sinFormulario: de("sin_formulario").sort(porNombre),
  };
}

// Lo que cuenta el menú y la franja del inicio: vencidos + por vencer.
export const contarAtencion = (filas: readonly FilaPadron[]): number =>
  filas.filter((f) => f.activo && (f.estado === "vencido" || f.estado === "por_vencer")).length;

// --- Excel ---
export type FilaExcel = Record<string, string | number>;

export function filasParaExcel(filas: readonly FilaPadron[]): FilaExcel[] {
  return filas.map((f) => ({
    DNI: f.dni ?? TEXTOS.dniOculto,
    // Un confidencial va con su código, igual que en pantalla.
    Afiliado: f.nombre,
    Ente: f.ente ?? "",
    Entidad: f.entidad ?? "",
    Circuito: NOMBRE_CIRCUITO[f.circuito],
    Programas: f.programas.map((p) => NOMBRE_PROGRAMA[p]).join(", "),
    Estado: NOMBRE_ESTADO_CRONICIDAD[f.estado],
    "Fecha del formulario": f.fechaFormulario ? fechaCorta(f.fechaFormulario) : "",
    Vence: f.vence ? fechaCorta(f.vence) : "",
    "Días restantes": f.diasRestantes ?? "",
    "Pendiente de autorización": f.pendiente ? "Sí" : "No",
    Activo: f.activo ? "Sí" : "No",
  }));
}

export const nombreArchivoExcel = (base: string, hoy: string) => `${base}_coberturas_${hoy}.xlsx`;

// --- números de los formularios ---
// Un número positivo con hasta dos decimales (coma o punto). Vacío = sin valor.
export function parsearNumero(texto: string): number | null | "invalido" {
  const limpio = texto.trim();
  if (limpio === "") return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(limpio)) return "invalido";
  return Number(limpio.replace(",", "."));
}
