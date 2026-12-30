// Textos de la bandeja del médico (/autorizaciones). Sin "server-only". Nada
// de datos de salud acá: nombres, diagnósticos y medicación llegan por datos.
import { fechaCorta } from "../formato";
import { codigoErrorFormulario, mensajeErrorFormulario } from "./textos";

export const TEXTOS_MEDICO = {
  nombre: "Autorizar formularios",
  bajada: "Formularios de cronicidad que carga el área. Revisá cada uno: si lo autorizás, vale 6 meses; si lo rechazás, tenés que explicar por qué.",
  privacidad: "Son datos de salud: no los compartas ni los copies fuera del portal.",
  tarjetaPendientes: (n: number) => (n === 1 ? "1 pendiente" : `${n} pendientes`),
  tarjetaAlDia: "Sin pendientes",
  pestanas: "Qué formularios ver",
  pendientes: "Pendientes",
  revisados: "Revisados",
  vacioPendientes: "No hay formularios esperando tu autorización. Cuando el área cargue uno, te llega un aviso.",
  vacioRevisados: "Todavía no revisaste ningún formulario.",
  errorCarga: "No pudimos cargar los formularios. Probá de nuevo en un rato.",
  errorDetalle: "No pudimos abrir este formulario. Volvé a la lista y probá de nuevo.",
  noDisponible: "Este formulario ya no está disponible: puede que el área lo haya cancelado.",
  volverALista: "Volver a la lista",
  abrir: "Revisar",
  abrirRevisado: "Ver",
  cargadoPor: (quien: string, cuando: string) => `Cargado por ${quien} el ${cuando}`,
  decididoPor: (autorizado: boolean, quien: string, cuando: string) =>
    `${autorizado ? "Autorizado" : "Rechazado"} por ${quien} el ${cuando}`,
  cantidadMedicamentos: (n: number) => (n === 1 ? "1 medicamento" : `${n} medicamentos`),
  conCambioDosis: "Hay cambio de dosis",
  sinCambioDosis: "Sin cambio de dosis",
  propia: "Lo cargaste vos",
  confidencial: "Confidencial",
  pagina: (n: number, de: number) => `Página ${n} de ${de}`,
  anterior: "Anterior",
  siguiente: "Siguiente",
  resultadoAutorizado: "Formulario autorizado. El área ya lo ve en la ficha del afiliado.",
  resultadoRechazado: "Formulario rechazado. El área ya ve tu motivo para corregirlo.",
  // Detalle
  seccionAfiliado: "Afiliado",
  campoNombre: "Nombre",
  campoDni: "DNI",
  campoEnte: "Ente",
  campoEntidad: "Entidad",
  sinEnte: "Sin ente",
  campoProgramas: "Programas y diagnóstico",
  sinProgramas: "Sin programas cargados.",
  seccionMedicamentos: "Medicamentos del formulario",
  formularioAnterior: "Formulario anterior",
  sinFormularioAnterior: "No tiene un formulario anterior autorizado.",
  anteriorVigenteHasta: (vence: string, vencido: boolean) => `${vencido ? "Venció" : "Vence"} el ${fechaCorta(vence)}`,
  medicacionAnteriorFormulario: (cuando: string) => `Medicación autorizada el ${cuando}`,
  medicacionAnteriorArea: "Medicación que tenía cargada el área (sin dosis)",
  sinMedicacionAnterior: "No tenía medicación cargada.",
  suspendidos: "Estaban antes y este formulario no los trae",
  antes: "Antes",
  cambioDosisSi: "CAMBIO DE DOSIS: SI",
  cambioDosisNo: "Sin cambio de dosis",
  noCoincide: "Ojo: el formulario dice una cosa del cambio de dosis y la dosis cargada dice otra. Revisalo con el archivo.",
  seccionArchivos: "Formulario escaneado o fotografiado",
  abrirEnOtraPestana: "Abrir en otra pestaña",
  motivoDelRechazo: "Motivo del rechazo",
  esPropia: "Este formulario lo cargaste vos: lo tiene que decidir otra persona.",
  // Decidir
  autorizar: "Autorizar",
  rechazar: "Rechazar",
  confirmarAutorizar: (vence: string) => `Si lo autorizás, el formulario vale hasta el ${fechaCorta(vence)} (6 meses desde hoy) y la medicación pasa a ser la autorizada. No se puede deshacer.`,
  siAutorizar: "Sí, autorizar",
  motivoEtiqueta: "Motivo del rechazo",
  motivoAyuda: "Obligatorio. Lo lee quien cargó el formulario, para corregirlo.",
  confirmarRechazar: "Rechazar formulario",
  volver: "Volver",
  enviando: "Guardando…",
  motivoCorto: "Escribí el motivo del rechazo (al menos 3 caracteres).",
  motivoLargo: "El motivo es muy largo (máximo 500 caracteres).",
} as const;

export const RESULTADOS_DECISION = ["autorizado", "rechazado"] as const;
export type ResultadoDecisionUrl = (typeof RESULTADOS_DECISION)[number];

// Lo que se avisa en la lista al volver de decidir (una marca simple en la
// dirección, nunca un id ni un nombre).
export function resultadoDeParametro(valor: unknown): ResultadoDecisionUrl | null {
  return RESULTADOS_DECISION.find((r) => r === valor) ?? null;
}

// En el contexto del médico algunos códigos se leen distinto que para el área.
const MENSAJES_DECISION: Record<string, string> = {
  afiliado_dado_de_baja: "El afiliado está dado de baja: no se puede autorizar. Si corresponde, rechazá el formulario.",
  solicitud_ya_resuelta: "Este formulario ya lo resolvió otra persona o el área lo canceló. Volvé a la lista.",
  solicitud_no_encontrada: "Este formulario ya no está disponible. Volvé a la lista.",
  solicitud_propia: "Este formulario lo cargaste vos: lo tiene que decidir otra persona.",
};

export const codigoDeDecision = codigoErrorFormulario;

// El texto para el médico (genérico si el error no es conocido: nunca el crudo).
export function mensajeErrorDecision(mensaje: string): string {
  const codigo = codigoErrorFormulario(mensaje);
  return (codigo && MENSAJES_DECISION[codigo]) || mensajeErrorFormulario(mensaje);
}

// Códigos después de los cuales ya no tiene sentido seguir en esta pantalla.
export const CODIGOS_SIN_VUELTA = new Set(["solicitud_ya_resuelta", "solicitud_no_encontrada", "solicitud_propia"]);
