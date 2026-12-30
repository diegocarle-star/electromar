// Qué avisos de Inasistencias van a "Notificaciones del día" (la campana):
// funciones puras con `ahora` por parámetro, probadas en pruebas/inasistencias.
// Sin motivos, comentarios ni nombres: solo ids, estados y fechas.
import type { EstadoInasistencia } from "./tipos";

// Cuánto tiempo avisa una inasistencia ya resuelta.
export const DIAS_AVISO_RESOLUCION = 7;
const MS_DIA = 86_400_000;

export type TipoAvisoInasistencia = "justificada" | "no_justificada" | "certificado";

// Lo que se necesita de un aviso del propio empleado para decidir si avisa.
export type AvisoPropio = {
  id: number;
  estado: EstadoInasistencia;
  desde: string;
  hasta: string;
  resueltaEn: string | null;
  certificadoPedidoEn: string | null;
  // Creación del último archivo subido (null si no hay): un archivo posterior al
  // pedido lo atiende, igual que en la pantalla del aviso.
  ultimoArchivoEn: string | null;
};

export type AvisoInasistencia = {
  id: number;
  tipo: TipoAvisoInasistencia;
  instante: string; // resuelta_en o certificado_pedido_en
  desde: string;
  hasta: string;
};

export type AvisosInasistencias = {
  pendientesAdmin: number; // administradores: avisos de otros por resolver
  propios: AvisoInasistencia[]; // quien avisó: resueltas hace poco y certificados pedidos
};

export const SIN_AVISOS_INASISTENCIAS: AvisosInasistencias = { pendientesAdmin: 0, propios: [] };

// Desde cuándo una resolución todavía avisa (ISO), para filtrar en la consulta.
export const limiteResolucion = (ahora: Date): string => new Date(ahora.getTime() - DIAS_AVISO_RESOLUCION * MS_DIA).toISOString();

const aMs = (iso: string | null): number => (iso ? Date.parse(iso) : Number.NaN);

export function avisosPropios(filas: readonly AvisoPropio[], ahora: Date): AvisoInasistencia[] {
  const limite = ahora.getTime() - DIAS_AVISO_RESOLUCION * MS_DIA;
  const salida: AvisoInasistencia[] = [];
  for (const f of filas) {
    if (f.estado === "cancelada") continue;
    const fechas = { desde: f.desde, hasta: f.hasta };
    const resuelta = aMs(f.resueltaEn);
    if ((f.estado === "justificada" || f.estado === "no_justificada") && f.resueltaEn && resuelta >= limite) {
      salida.push({ id: f.id, tipo: f.estado, instante: f.resueltaEn, ...fechas });
    }
    const pedido = aMs(f.certificadoPedidoEn);
    const atendido = f.ultimoArchivoEn !== null && aMs(f.ultimoArchivoEn) >= pedido;
    if (f.certificadoPedidoEn && Number.isFinite(pedido) && !atendido) {
      salida.push({ id: f.id, tipo: "certificado", instante: f.certificadoPedidoEn, ...fechas });
    }
  }
  return salida.sort((a, b) => aMs(b.instante) - aMs(a.instante) || b.id - a.id);
}
