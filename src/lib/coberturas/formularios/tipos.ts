// Formas de datos de la autorización médica de formularios, TAL COMO viajan
// entre la app y las RPC (migración 20261215200000_coberturas_formularios_medico).
// Sin "server-only": las usan también los componentes del navegador.
import type { MimeAdjunto } from "../adjuntos";
import type { UnidadConcentracion, UnidadDosis } from "../dosis";
import type { EstadoCronicidad, Programa } from "../textos";

export type EstadoSolicitud = "pendiente" | "autorizado" | "rechazado" | "cancelado";
export type EstadoRevision = Exclude<EstadoSolicitud, "cancelado">;

// --- lo que se manda a cob_enviar_formulario ---
export type MedicamentoRpc = {
  nombre_generico: string;
  presentacion: string;
  dosis_diaria: string;
  cambio_dosis: boolean;
  posologia: string;
  a_demanda?: boolean;
  dosis_cantidad?: number | null;
  dosis_unidad?: UnidadDosis | null;
  envase_cantidad?: number | null;
  envase_unidad?: UnidadDosis | null;
  concentracion_valor?: number | null;
  concentracion_unidad?: UnidadConcentracion | null;
};
export type ArchivoRpc = { ruta: string; nombre: string; mime: MimeAdjunto };
export type ParametrosEnviar = { p_afiliado_id: number; p_medicamentos: MedicamentoRpc[]; p_archivos: ArchivoRpc[] };

// --- cob_decidir_formulario ---
export type ParametrosDecidir = { p_autoriza: boolean; p_motivo: string | null };
// fecha y vence ("AAAA-MM-DD"): null si se rechazó.
export type ResultadoDecision = { id: number; estado: "autorizado" | "rechazado"; fecha: string | null; vence: string | null };

// --- cob_formularios_bandeja ---
export type VistaBandeja = "pendientes" | "revisados";
export type FilaBandeja = {
  id: number;
  estado: EstadoRevision;
  afiliado: string; // confidencial: su código, nunca el nombre
  confidencial: boolean;
  dni: string | null; // confidencial: null
  ente: string | null;
  entidad: string | null;
  cantidad_medicamentos: number;
  hay_cambio_dosis: boolean;
  cargado_por: string;
  cargado_en: string;
  decidido_por: string | null;
  decidido_en: string | null;
  propia: boolean; // la cargó quien mira: no la puede decidir
};
export type Bandeja = { total: number; filas: FilaBandeja[] };

// --- cob_formulario_detalle ---
export type MedicamentoDetalle = MedicamentoRpc & { id: number };
export type LineaMedicacionAnterior = {
  descripcion: string;
  // Solo si viene de un formulario autorizado (origen "formulario").
  nombre_generico: string | null;
  presentacion: string | null;
  dosis_diaria: string | null;
  posologia: string | null;
  // Solo si la cargó el área (origen "area").
  cantidad_mensual: number | null;
};
export type MedicacionAnterior = {
  origen: "formulario" | "area";
  autorizada_en: string | null;
  lineas: LineaMedicacionAnterior[];
};
export type DetalleFormulario = {
  solicitud: {
    id: number;
    estado: EstadoRevision;
    cargado_por: string;
    cargado_en: string;
    decidido_por: string | null;
    decidido_en: string | null;
    motivo_rechazo: string | null;
    propia: boolean;
  };
  afiliado: {
    nombre: string; // completo, también si es confidencial
    dni: string;
    confidencial: boolean;
    codigo: string | null;
    ente: string | null;
    entidad: string | null;
    programas: { programa: Programa; diagnostico: string | null }[];
  };
  medicamentos: MedicamentoDetalle[];
  archivos: { id: string; nombre: string; mime: MimeAdjunto; bytes: number }[];
  formulario_anterior: { fecha: string; vence: string; estado: EstadoCronicidad } | null;
  medicacion_anterior: MedicacionAnterior | null;
};

// --- cob_formulario_archivo ---
export type ArchivoFormulario = { id: string; ruta: string; nombre: string; mime: MimeAdjunto; bytes: number };
