// Tipos compartidos del módulo Prestadores (sin "server-only": los usan el
// servidor, los componentes del navegador y las pruebas unitarias).

export type OrigenPrestador = "prestadores" | "fecliba" | "aclinor" | "prestadores+fecliba" | "manual";

export type PrestadorBase = {
  origen: OrigenPrestador;
  nombre: string;
  razonSocial: string | null;
  cuit: string | null;
  cuitDigitos: string | null;
  bienestarSalud: string | null;
  pensandoSalud: string | null;
  tieneBienestar: boolean;
  tienePensando: boolean;
  planesTexto: string | null;
  red: string | null;
  zona: string | null;
  localidad: string | null;
  provincia: string | null;
  direccion: string | null;
  distrito: string | null;
  codigoPrestador: string | null;
  convenio: string | null;
  usuarioPresmed: string | null;
  plazoPago: string | null;
  telefonos: string | null;
  mails: string | null;
  mailConvenios: string | null;
  mailFacturacion: string | null;
  mailPagos: string | null;
  mailAutorizaciones: string | null;
  mailInternacion: string | null;
  banco: string | null;
  cbu: string | null;
  ultimoAumento: string | null;
  contratoPensando: string | null;
  ambasFirmas: string | null;
  cartaAdhesion: string | null;
  normasBs: string | null;
  normasPs: string | null;
  observaciones: string | null;
  publicaEnCartilla: boolean;
};

export type Prestador = PrestadorBase & {
  id: number;
  orden: number;
  editadoManualmente: boolean;
  actualizadoEn: string | null;
};

export type TipoAbm = "ALTA" | "MODIFICACION" | "BAJA";

export type CambioAbm = {
  campo: string;
  antes: string | null;
  despues: string | null;
};

export type RegistroAbm = {
  id: number;
  prestadorId: number | null;
  tipo: TipoAbm;
  codigoPrestador: string | null;
  convenio: string | null;
  prestadorNombre: string;
  cuit: string | null;
  cambios: CambioAbm[];
  resumen: string;
  usuarioNombre: string;
  creadoEn: string;
};

export type ImportacionPrestadores = {
  id: number;
  archivoNombre: string;
  cantidad: number;
  importadoPorNombre: string;
  importadoEn: string;
};

export type HojaExcel = {
  nombre: string;
  filas: readonly (readonly unknown[])[];
};

export type ResumenParseo = {
  total: number;
  desdePrestadores: number;
  feclibaEnriquecidos: number;
  feclibaNuevos: number;
  aclinor: number;
  avisos: string[];
};

export type ResultadoParseo = {
  filas: PrestadorBase[];
  resumen: ResumenParseo;
};

export type FiltroEntidad = "todas" | "bienestar" | "pensando" | "ambas" | "ninguna";
export type FiltroPublica = "todos" | "si" | "no";

export type FiltrosPrestadores = {
  texto: string;
  entidad: FiltroEntidad;
  red: string; // "todas" | "__sin_red__" | nombre exacto de red
  provincia: string; // "todas" | nombre exacto de provincia
  zona: string; // "todas" | nombre exacto de zona
  plazo: string; // "todos" | texto exacto de plazo
  publica: FiltroPublica;
};

export type OrdenPrestadores = "nombre-asc" | "nombre-desc" | "provincia" | "red" | "plazo";

export const FILTRO_SIN_RED = "__sin_red__";

// --- Cartilla médica y Farmacias ---

export type TipoCartilla = "medica" | "farmacia";
export type OrigenCartilla = "cartilla" | "manual";
export type CuitOrigen = "archivo" | "individual" | "red" | "manual";

export type ServicioCartilla = {
  rubro: string | null;
  tipoServicio: string | null;
  especialidad: string | null;
};

export type SedeCartillaBase = {
  tipo: TipoCartilla;
  origen: OrigenCartilla;
  prestadorId: number | null;
  razonSocial: string;
  cuit: string | null;
  cuitDigitos: string | null;
  cuitOrigen: CuitOrigen | null;
  direccion: string | null;
  zona: string | null;
  localidad: string | null;
  provincia: string | null;
  telefono1: string | null;
  telefono2: string | null;
  planesBienestar: string | null;
  planesPensando: string | null;
  tieneBienestar: boolean;
  tienePensando: boolean;
  red: string | null;
  servicios: ServicioCartilla[];
  observaciones: string | null;
};

export type SedeCartilla = SedeCartillaBase & {
  id: number;
  orden: number;
  editadoManualmente: boolean;
  actualizadoEn: string | null;
};

export type ImportacionCartilla = {
  id: number;
  archivoNombre: string;
  cantidadMedica: number;
  cantidadFarmacias: number;
  cuitsArchivo: number;
  cuitsIndividual: number;
  cuitsRed: number;
  sinCuit: number;
  importadoPorNombre: string;
  importadoEn: string;
};

export type RegistroAbmCartilla = {
  id: number;
  sedeId: number | null;
  ambito: TipoCartilla;
  tipo: TipoAbm;
  razonSocial: string;
  cuit: string | null;
  localidad: string | null;
  red: string | null;
  cambios: CambioAbm[];
  resumen: string;
  usuarioNombre: string;
  creadoEn: string;
};

export type ResumenParseoCartilla = {
  filasMedicasOriginales: number;
  sedesMedicas: number;
  filasFarmaciasOriginales: number;
  farmacias: number;
  avisos: string[];
};

export type ResultadoParseoCartilla = {
  sedesMedicas: SedeCartillaBase[];
  farmacias: SedeCartillaBase[];
  resumen: ResumenParseoCartilla;
};

export type ItemSinCuit = {
  tipo: TipoCartilla;
  razonSocial: string;
  localidad: string | null;
  provincia: string | null;
  red: string | null;
};

export type ResumenCruceCuit = {
  total: number;
  archivo: number;
  individual: number;
  red: number;
  sinCuit: number;
  sinCuitLista: ItemSinCuit[];
};

export type FiltrosCartillaMedica = {
  texto: string;
  rubro: string;
  tipoServicio: string;
  especialidad: string;
  entidad: FiltroEntidad;
  provincia: string;
  zona: string;
  localidad: string;
  red: string;
};

export type FiltrosFarmacias = {
  texto: string;
  entidad: FiltroEntidad;
  provincia: string;
  localidad: string;
  red: string;
};

export type OrdenCartilla = "nombre-asc" | "nombre-desc" | "provincia" | "localidad" | "red";
