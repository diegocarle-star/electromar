// Lógica de la ficha del afiliado para los formularios que autoriza el médico:
// historial unificado, botón de carga, medicación autorizada vs. del área,
// precarga y errores por campo. Funciones puras, probadas en
// pruebas/coberturas/formularios.prueba.ts. Sin "server-only" y con imports
// relativos: las usan el servidor y los componentes del navegador.
import type { MimeAdjunto } from "../adjuntos";
import { formatoNumeroDosis } from "../dosis";
import type { EstadoCronicidad } from "../textos";
import { ERRORES_FORMULARIOS, ERRORES_FORMULARIOS_EXTRA } from "./textos";
import type { EstadoSolicitud, MedicamentoDetalle } from "./tipos";
import { indiceRepetido, LIMITES_FORMULARIO, MEDICAMENTO_VACIO, validarMedicamento, type FormularioMedicamento, type OpcionesValidacionFormulario } from "./validar";

export type ArchivoGuardado = { id: string; nombre: string; mime: MimeAdjunto; bytes: number };

// Una solicitud tal como la lee el área (con RLS), con sus medicamentos y archivos.
export type SolicitudFicha = {
  id: number;
  estado: EstadoSolicitud;
  cargadoPor: string;
  cargadoEn: string;
  decididoPor: string | null;
  decididoEn: string | null;
  motivoRechazo: string | null;
  canceladoPor: string | null;
  canceladoEn: string | null;
  formularioId: number | null;
  medicamentos: MedicamentoDetalle[];
  archivos: ArchivoGuardado[];
};

// Una fila de cob_formularios_cronicidad (la fecha desde la que corren los 6 meses).
export type FormularioConFecha = { id: number; fecha: string; cargadoPorNombre: string | null; cargadoEn: string };

// --- historial ---
export type EntradaHistorial =
  | { tipo: "solicitud"; clave: string; solicitud: SolicitudFicha; fecha: string | null }
  | { tipo: "anterior"; clave: string; formulario: FormularioConFecha };

const instante = (texto: string) => Date.parse(texto) || 0;

// Las solicitudes y, aparte, los formularios que solo tienen fecha (los que
// vienen del Excel, anteriores al circuito del médico). El que creó una
// autorización no se repite: ya es la solicitud. Del más nuevo al más viejo.
export function armarHistorial(
  solicitudes: readonly SolicitudFicha[],
  formularios: readonly FormularioConFecha[],
): EntradaHistorial[] {
  const fechaDe = new Map(formularios.map((f) => [f.id, f.fecha]));
  const deSolicitud = new Set(solicitudes.map((s) => s.formularioId).filter((id): id is number => id !== null));
  const entradas: { cuando: number; id: number; entrada: EntradaHistorial }[] = [
    ...solicitudes.map((solicitud) => ({
      cuando: instante(solicitud.cargadoEn),
      id: solicitud.id,
      entrada: {
        tipo: "solicitud" as const,
        clave: `s${solicitud.id}`,
        solicitud,
        fecha: solicitud.formularioId === null ? null : (fechaDe.get(solicitud.formularioId) ?? null),
      },
    })),
    ...formularios
      .filter((f) => !deSolicitud.has(f.id))
      .map((formulario) => ({
        cuando: instante(formulario.cargadoEn),
        id: formulario.id,
        entrada: { tipo: "anterior" as const, clave: `v${formulario.id}`, formulario },
      })),
  ];
  return entradas.sort((a, b) => b.cuando - a.cuando || b.id - a.id).map((e) => e.entrada);
}

export const solicitudPendiente = (solicitudes: readonly SolicitudFicha[]): SolicitudFicha | null =>
  solicitudes.find((s) => s.estado === "pendiente") ?? null;

// --- botón de carga ---
export type AccionCarga = { puede: boolean; etiqueta: string; motivoBloqueo: string | null };

export const MOTIVO_AFILIADO_DE_BAJA = "El afiliado está dado de baja: no se le puede cargar un formulario.";
export const MOTIVO_HAY_PENDIENTE =
  "Ya hay un formulario esperando al médico. Si está mal, cancelalo y cargá otro.";

export function accionCarga(datos: { activo: boolean; hayPendiente: boolean; estado: EstadoCronicidad }): AccionCarga {
  const sinFormulario = datos.estado === "sin_formulario" || datos.estado === "sin_dato";
  const etiqueta = sinFormulario ? "Cargar formulario" : "Renovar formulario";
  if (!datos.activo) return { puede: false, etiqueta, motivoBloqueo: MOTIVO_AFILIADO_DE_BAJA };
  if (datos.hayPendiente) return { puede: false, etiqueta, motivoBloqueo: MOTIVO_HAY_PENDIENTE };
  return { puede: true, etiqueta, motivoBloqueo: null };
}

// --- medicación autorizada vs. del área ---
export type LineaConOrigen = { origen: "area" | "formulario"; solicitudMedicamentoId: number | null };
export type LineaAutorizada<T> = {
  linea: T;
  medicamento: MedicamentoDetalle | null;
  autorizadoEn: string | null;
  autorizadoPor: string | null;
};

// Lo autorizado por el médico no se edita ni se quita; lo del área, sí.
export function separarMedicacion<T extends LineaConOrigen>(
  lineas: readonly T[],
  solicitudes: readonly SolicitudFicha[],
): { autorizadas: LineaAutorizada<T>[]; delArea: T[] } {
  const origen = new Map<number, { medicamento: MedicamentoDetalle; solicitud: SolicitudFicha }>();
  for (const solicitud of solicitudes) {
    for (const medicamento of solicitud.medicamentos) origen.set(medicamento.id, { medicamento, solicitud });
  }
  const autorizadas: LineaAutorizada<T>[] = [];
  const delArea: T[] = [];
  for (const linea of lineas) {
    if (linea.origen !== "formulario") {
      delArea.push(linea);
      continue;
    }
    const dato = linea.solicitudMedicamentoId === null ? undefined : origen.get(linea.solicitudMedicamentoId);
    autorizadas.push({
      linea,
      medicamento: dato?.medicamento ?? null,
      autorizadoEn: dato?.solicitud.decididoEn ?? null,
      autorizadoPor: dato?.solicitud.decididoPor ?? null,
    });
  }
  return { autorizadas, delArea };
}

// --- precarga de la carga ---
const aBorrador = (m: MedicamentoDetalle): FormularioMedicamento => ({
  nombreGenerico: m.nombre_generico,
  presentacion: m.presentacion,
  dosisDiaria: m.dosis_diaria,
  cambioDosis: m.cambio_dosis,
  posologia: m.posologia,
  aDemanda: m.a_demanda ?? false,
  dosisCantidad: m.dosis_cantidad !== null && m.dosis_cantidad !== undefined ? formatoNumeroDosis(Number(m.dosis_cantidad)) : "",
  dosisUnidad: m.dosis_unidad ?? "comprimidos",
  envaseCantidad: m.envase_cantidad !== null && m.envase_cantidad !== undefined ? formatoNumeroDosis(Number(m.envase_cantidad)) : "",
  envaseUnidad: m.envase_unidad ?? "comprimidos",
  concentracionValor: m.concentracion_valor !== null && m.concentracion_valor !== undefined ? formatoNumeroDosis(Number(m.concentracion_valor)) : "",
  concentracionUnidad: m.concentracion_unidad ?? "",
});

// Corregir un rechazado: todo como estaba (los archivos se vuelven a subir).
export const precargarDesdeMedicamentos = (medicamentos: readonly MedicamentoDetalle[]): FormularioMedicamento[] =>
  medicamentos.map(aBorrador);

// Partir de la medicación vigente para no tipear de nuevo. Si hay un cambio de
// dosis lo tiene que decir la persona: queda sin elegir. Lo del área solo tiene
// una descripción, que va como genérico para que la corrija.
export function precargarDesdeVigente<T extends { descripcion: string }>(
  autorizadas: readonly LineaAutorizada<T>[],
  delArea: readonly T[],
): FormularioMedicamento[] {
  const deAutorizadas = autorizadas.map(({ linea, medicamento }): FormularioMedicamento =>
    medicamento
      ? { ...aBorrador(medicamento), cambioDosis: null }
      : { ...MEDICAMENTO_VACIO, nombreGenerico: [...linea.descripcion].slice(0, LIMITES_FORMULARIO.nombreGenericoMax).join("") },
  );
  const deArea = delArea.map(
    (l): FormularioMedicamento => ({
      ...MEDICAMENTO_VACIO,
      nombreGenerico: [...l.descripcion].slice(0, LIMITES_FORMULARIO.nombreGenericoMax).join(""),
    }),
  );
  return [...deAutorizadas, ...deArea].slice(0, LIMITES_FORMULARIO.medicamentosMax);
}

// --- errores por campo ---
export type CampoMedicamento = keyof FormularioMedicamento;
export type CampoFormulario = CampoMedicamento | "medicamentos" | "archivos" | "general";
export type ErroresMedicamento = Partial<Record<CampoMedicamento, string>>;

const CAMPOS_MEDICAMENTO: readonly CampoMedicamento[] = ["nombreGenerico", "presentacion", "dosisDiaria", "cambioDosis", "posologia"];
const MEDICAMENTO_COMPLETO: FormularioMedicamento = {
  nombreGenerico: "Genérico",
  presentacion: "Presentación",
  dosisDiaria: "Dosis",
  cambioDosis: false,
  posologia: "Posología",
  aDemanda: false,
  dosisCantidad: "1",
  dosisUnidad: "comprimidos",
  envaseCantidad: "30",
  envaseUnidad: "comprimidos",
  concentracionValor: "",
  concentracionUnidad: "",
};

// Todos los campos que están mal de un medicamento (no solo el primero): se
// valida cada uno con los demás en regla.
export function erroresDeMedicamento(m: FormularioMedicamento, opciones?: OpcionesValidacionFormulario): ErroresMedicamento {
  const errores: ErroresMedicamento = {};
  for (const campo of CAMPOS_MEDICAMENTO) {
    const r = validarMedicamento({ ...MEDICAMENTO_COMPLETO, [campo]: m[campo] });
    if (!r.ok) errores[campo] = r.error;
  }
  const exigir = opciones?.exigirDosisNumerica === true;
  if (exigir || m.aDemanda || m.dosisCantidad || m.envaseCantidad || m.concentracionValor || m.concentracionUnidad) {
    const baseDosis = {
      ...MEDICAMENTO_COMPLETO,
      aDemanda: m.aDemanda,
      dosisCantidad: m.dosisCantidad,
      dosisUnidad: m.dosisUnidad,
    };
    const rDosis = validarMedicamento(baseDosis, { exigirDosisNumerica: exigir });
    if (!rDosis.ok && (rDosis.codigo === "dosis_valor_invalido" || rDosis.codigo === "dosis_unidad_invalida")) {
      errores[rDosis.codigo === "dosis_unidad_invalida" ? "dosisUnidad" : "dosisCantidad"] = rDosis.error;
    }
    const baseEnv = {
      ...MEDICAMENTO_COMPLETO,
      aDemanda: m.aDemanda,
      dosisCantidad: m.aDemanda ? "" : "1",
      dosisUnidad: m.aDemanda ? "" : ("comprimidos" as const),
      envaseCantidad: m.envaseCantidad,
      envaseUnidad: m.envaseUnidad,
    };
    const rEnv = validarMedicamento(baseEnv, { exigirDosisNumerica: exigir });
    if (!rEnv.ok && (rEnv.codigo === "envase_valor_invalido" || rEnv.codigo === "envase_unidad_invalida")) {
      errores[rEnv.codigo === "envase_unidad_invalida" ? "envaseUnidad" : "envaseCantidad"] = rEnv.error;
    }
    const baseConc = {
      ...MEDICAMENTO_COMPLETO,
      concentracionValor: m.concentracionValor,
      concentracionUnidad: m.concentracionUnidad,
    };
    const rConc = validarMedicamento(baseConc, { exigirDosisNumerica: exigir });
    if (!rConc.ok && rConc.codigo === "concentracion_invalida") {
      errores.concentracionValor = rConc.error;
    }
  }
  return errores;
}

export type ErroresBorrador = {
  porMedicamento: ErroresMedicamento[];
  medicamentos: string | null;
  archivos: string | null;
  hayErrores: boolean;
};

export function erroresDeBorrador(
  medicamentos: readonly FormularioMedicamento[],
  cantidadArchivos: number,
  opciones?: OpcionesValidacionFormulario,
): ErroresBorrador {
  const porMedicamento = medicamentos.map((m) => erroresDeMedicamento(m, opciones));
  let sobreMedicamentos: string | null = null;
  if (medicamentos.length === 0) sobreMedicamentos = ERRORES_FORMULARIOS.medicamentos_requeridos;
  else if (medicamentos.length > LIMITES_FORMULARIO.medicamentosMax) sobreMedicamentos = ERRORES_FORMULARIOS.demasiados_medicamentos;
  let sobreArchivos: string | null = null;
  if (cantidadArchivos === 0) sobreArchivos = ERRORES_FORMULARIOS.archivos_requeridos;
  else if (cantidadArchivos > LIMITES_FORMULARIO.archivosMax) sobreArchivos = ERRORES_FORMULARIOS.demasiados_archivos;
  return {
    porMedicamento,
    medicamentos: sobreMedicamentos,
    archivos: sobreArchivos,
    hayErrores: porMedicamento.some((e) => Object.keys(e).length > 0) || sobreMedicamentos !== null || sobreArchivos !== null,
  };
}

// Lo que se revisa antes de enviar: erroresDeBorrador y, además, que no haya
// dos medicamentos iguales.
export function erroresDeEnvio(
  medicamentos: readonly FormularioMedicamento[],
  cantidadArchivos: number,
  opciones?: OpcionesValidacionFormulario,
): ErroresBorrador {
  const errores = erroresDeBorrador(medicamentos, cantidadArchivos, opciones);
  if (errores.medicamentos !== null || indiceRepetido(medicamentos) === null) return errores;
  return { ...errores, medicamentos: ERRORES_FORMULARIOS_EXTRA.medicamento_repetido, hayErrores: true };
}

const CAMPO_POR_CODIGO: Record<string, CampoFormulario> = {
  generico_invalido: "nombreGenerico",
  presentacion_requerida: "presentacion",
  dosis_invalida: "dosisDiaria",
  dosis_valor_invalido: "dosisCantidad",
  dosis_unidad_invalida: "dosisUnidad",
  envase_valor_invalido: "envaseCantidad",
  envase_unidad_invalida: "envaseUnidad",
  concentracion_invalida: "concentracionValor",
  cambio_dosis_requerido: "cambioDosis",
  posologia_invalida: "posologia",
  medicamentos_requeridos: "medicamentos",
  demasiados_medicamentos: "medicamentos",
  medicamento_repetido: "medicamentos",
  archivos_requeridos: "archivos",
  demasiados_archivos: "archivos",
  adjunto_invalido: "archivos",
  adjunto_no_encontrado: "archivos",
  adjunto_usado: "archivos",
  adjunto_grande: "archivos",
};

// En qué campo mostrar el error de un código de la base o de validarSolicitud.
export const campoDeCodigo = (codigo: string): CampoFormulario => CAMPO_POR_CODIGO[codigo] ?? "general";
