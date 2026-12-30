// Qué hoja es cada una y dónde está cada columna. Las columnas se buscan por
// el texto del encabezado (no por posición): en el Excel real cambian de lugar
// entre hojas y alguna trae el encabezado de la primera columna vacío.
import { celdaATexto, clave } from "./texto";
import type { TipoHoja } from "./tipos";

const TIPOS_DE_HOJA: Record<string, TipoHoja> = {
  DIABETES: "diabetes",
  ANTICONCEPTIVOS: "anticonceptivos",
  DISCAPACIDAD: "discapacidad",
  HIV: "hiv",
  ONCOLOGIA: "oncologia",
  "OTRAS PATOLOGIAS": "otras",
  "70-40%": "cobertura_70_40",
  "AUDITORIA OSFOT": "auditoria",
  "RECUPERO SUR": "sur",
};

export const tipoDeHoja = (nombre: string): TipoHoja | null => TIPOS_DE_HOJA[clave(nombre)] ?? null;

export type Campo =
  | "nombre"
  | "dni"
  | "condicion"
  | "obraSocial"
  | "provincia"
  | "localidad"
  | "patologia"
  | "envio"
  | "medicamentos"
  | "cobertura"
  | "costo"
  | "tratamientoMedicamentoso"
  | "tratamientoPrestacional"
  | "prestadores"
  | "otrasPatologias"
  | "intervenciones";

// Cada encabezado empieza con este texto (sin tildes, en mayúsculas).
const ENCABEZADOS: readonly (readonly [string, Campo])[] = [
  ["APELLIDO Y NOMBRE", "nombre"],
  ["DNI", "dni"],
  ["TIT/ADHE", "condicion"],
  ["OBRA SOCIAL", "obraSocial"],
  ["PROVINCIA", "provincia"],
  ["LOCALIDAD", "localidad"],
  ["PATOLOGIA", "patologia"],
  ["ENVIO FORMULARIO", "envio"],
  ["MEDICAMENTOS", "medicamentos"],
  ["COB ", "cobertura"],
  ["COSTO", "costo"],
  ["TRATAMIENTO MEDICAMENTOSO", "tratamientoMedicamentoso"],
  ["TRATAMIENTO PRESTACIONAL", "tratamientoPrestacional"],
  ["PRESTADORES", "prestadores"],
  ["OTRAS PATOLOGIAS", "otrasPatologias"],
  ["INTERVENCIONES", "intervenciones"],
];

// Columnas que no deben tomarse por prefijo si el encabezado habla del titular.
const CAMPOS_SIN_TITULAR: readonly Campo[] = ["dni", "obraSocial"];

function campoDe(texto: string, exacta: boolean): Campo | undefined {
  return ENCABEZADOS.find(([rotulo, campo]) => {
    if (exacta) return texto === rotulo.trim();
    return texto.startsWith(rotulo) && !(CAMPOS_SIN_TITULAR.includes(campo) && texto.includes("TITULAR"));
  })?.[1];
}

// Cuántas filas de arriba se miran buscando el encabezado (recupero SUR trae un título antes).
const FILAS_PARA_ENCABEZADO = 5;

export type MapaColumnas = {
  // Índice (desde 0) de la fila del encabezado.
  filaEncabezado: number;
  columnas: Partial<Record<Campo, number>>;
  // Columnas sin rótulo a la derecha de COSTO: aclaraciones de recupero SUR.
  aclaraciones: number[];
};

export function ubicarColumnas(filas: readonly (readonly unknown[])[]): MapaColumnas | null {
  const tope = Math.min(filas.length, FILAS_PARA_ENCABEZADO);
  for (let i = 0; i < tope; i++) {
    const encabezados = filas[i].map((c) => clave(celdaATexto(c)));
    if (!encabezados.includes("DNI")) continue;
    const columnas: Partial<Record<Campo, number>> = {};
    // Primero la coincidencia exacta ("DNI"), después el prefijo: así "DNI TITULAR" no pisa a "DNI".
    for (const exacta of [true, false]) {
      encabezados.forEach((texto, indice) => {
        const campo = campoDe(texto, exacta);
        if (campo && columnas[campo] === undefined) columnas[campo] = indice;
      });
    }
    const dni = columnas.dni ?? 0;
    // Si el encabezado del nombre está vacío, el nombre es la columna de al lado del DNI.
    if (columnas.nombre === undefined && dni > 0) columnas.nombre = dni - 1;
    const costo = columnas.costo;
    const aclaraciones =
      costo === undefined ? [] : encabezados.map((_, indice) => indice).filter((indice) => indice > costo && encabezados[indice] === "");
    return { filaEncabezado: i, columnas, aclaraciones };
  }
  return null;
}
