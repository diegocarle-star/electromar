// Tipos de la vista "Facturas recibidas". Se comparten entre el servidor
// (que lee la planilla) y el navegador (que filtra y muestra).

export type TipoEmisor = "Prestador" | "Droguería";

/** Una fila de detalle de la factura (práctica / afiliado). Datos de salud. */
export type LineaFactura = {
  afiliado: string;
  plan: string;
  fechaRealizacion: string;
  autorizacion: string;
  transaccion: string;
  modalidad: string; // Ambulatorio / Internación
};

export type Factura = {
  id: string; // hoja + fila de inicio, para usar como clave
  emisor: TipoEmisor;
  fechaMail: string | null; // ISO (AAAA-MM-DDTHH:mm), para ordenar
  fechaMailTexto: string; // como está en la planilla
  prestador: string;
  cuit: string;
  ente: string; // Pensando Salud / Bienestar Salud / OSFOT
  tipoFactura: string; // A, B, C
  nroFactura: string;
  total: number | null;
  totalTexto: string;
  periodoFacturado: string;
  plazoPago: string;
  observaciones: string;
  controlado: boolean | null; // null = sin dato o valor no reconocido
  controladoTexto: string;
  linkMail: string | null;
  linkPdf: string | null;
  semana: string; // columna "Período" (semana en que se procesó el mail)
  lineas: number; // cantidad de filas de detalle
  detalle?: LineaFactura[]; // solo viaja si el usuario puede ver datos de afiliados
};

export type Planilla = {
  origen: "google" | "demo";
  leidaEn: string; // ISO
  facturas: Factura[];
  avisos: string[]; // problemas de lectura (columnas que faltan, etc.)
};
