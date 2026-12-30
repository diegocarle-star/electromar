// Tipos de Vacaciones. Sin "server-only": los usan el navegador y las pruebas.
export const ESTADOS_PEDIDO = ["pendiente", "aprobada", "rechazada", "cancelada"] as const;
export type EstadoPedido = (typeof ESTADOS_PEDIDO)[number];

// Primer año con vacaciones en el portal (la base no acepta uno anterior).
export const ANIO_MINIMO = 2026;

// El saldo lo calcula la base (vacaciones_resumen). `corresponden` y
// `disponible` son null sin fecha de ingreso, y null nunca es 0.
export type SaldoVacaciones = {
  perfilId: string;
  anio: number;
  fechaIngreso: string | null;
  corresponden: number | null;
  trabajados: number | null; // solo con menos de 6 meses (1 día cada 20)
  trabajadosAMano: boolean;
  ajustes: number;
  aprobados: number;
  pendientes: number;
  disponible: number | null; // puede ser negativo
  convenio: boolean; // está en el 108/75 (Sanidad)
  domingos: number; // los que suma el convenio, ya incluidos en `corresponden`
};

export type PedidoVacaciones = {
  id: number;
  perfilId: string;
  perfilNombre: string | null;
  anio: number;
  desde: string;
  hasta: string;
  dias: number;
  observaciones: string | null;
  estado: EstadoPedido;
  cargadoPorNombre: string;
  cargadoPorOtro: boolean; // por id: los nombres cambian y se repiten
  resueltoPorNombre: string | null;
  resueltoEn: string | null;
  motivoResolucion: string | null;
  creadoEn: string;
};

export type AjusteVacaciones = { id: number; anio: number; dias: number; motivo: string; autorNombre: string; creadoEn: string };

export type MismaArea = { nombre: string; desde: string; hasta: string };

export type PendienteVacaciones = PedidoVacaciones & {
  saldo: SaldoVacaciones | null; // null si la persona ya no está activa
  mismasAreas: MismaArea[]; // otras personas de sus áreas con vacaciones aprobadas en esos días
  cruzaInasistencia: boolean;
};

// Una fila de la lista "Personas" (solo internos activos).
export type PersonaVacaciones = { perfilId: string; nombre: string; saldo: SaldoVacaciones };

// `saldo` null: la persona está inactiva (no entra en el resumen).
export type DetallePersonaVacaciones = {
  perfilId: string;
  nombre: string;
  saldo: SaldoVacaciones | null;
  pedidos: PedidoVacaciones[];
  ajustes: AjusteVacaciones[];
};

export type MisVacaciones = { saldos: SaldoVacaciones[]; pedidos: PedidoVacaciones[]; ajustes: AjusteVacaciones[] };

export type FiltrosVacaciones = { persona?: string; anio?: number; estado?: EstadoPedido };
