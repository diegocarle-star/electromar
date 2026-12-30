// Tipos de Cuadros Tarifarios SSS (Res. 645/2025). Sin dependencias: se
// prueban con tsx en pruebas/cuadros-tarifarios.

/** Una celda tal como la devuelve SheetJS con { header: 1, raw: true }. */
export type Celda = string | number | null;

/** Una solapa del Excel: filas x columnas (índice 0 = fila 1, columna 0 = A). */
export type Hoja = { nombre: string; celdas: Celda[][] };

/** Modalidad de adhesión, como la pide la SSS: 1 = Directo, 0 = Desregula. */
export type Modalidad = 0 | 1;

export type Hallazgo = {
  gravedad: "error" | "aviso";
  mensaje: string;
  donde?: string; // por ejemplo "BIENESTAR, fila 12"
};

export type Precio = { plan: string; desde: number; hasta: number; valor: number };

/** Un bloque "Nomina Directos/Desregulados" con el pie que le corresponde. */
export type Bloque = {
  hoja: string;
  fila: number; // fila del título "Nomina ...", numerada como en Excel
  empresa: string;
  modalidad: Modalidad;
  periodo: number; // AAAAMM
  precios: Precio[];
  regiones: string[]; // ya normalizadas (mayúsculas, sin tildes)
  copago: 0 | 1;
  capitas: number;
  rnemp: number;
};
