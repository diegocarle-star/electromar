// Datos del afiliado y de la medicación de una fila: lo que, si falta, bloquea la fila.
import { separarCodigo } from "../importar/fila";
import { LIMITES, largo } from "../validar";
import type { MapaColumnasPedidos } from "./hojas";
import { parsearCuilDni, recortarTextoLinea } from "./parsear";
import { textoCelda } from "./planilla";
import type { TipoProblemaPedido } from "./tipos";

export type Identidad = {
  dni: string;
  cuil: string | null;
  nombre: string;
  esConfidencial: boolean;
  codigoConfidencial: string | null;
  diagnostico: string;
};

export type Medicacion = { texto: string; recortada: boolean; original: string | null; inferida: boolean };

export type Bloqueo = { bloqueo: TipoProblemaPedido };

export function leerIdentidad(
  celdas: readonly unknown[],
  cols: MapaColumnasPedidos,
  avisar: (t: TipoProblemaPedido) => void,
): Identidad | Bloqueo {
  const cuitDni = parsearCuilDni(celdas[cols.cuit]);
  if (!cuitDni) return { bloqueo: "dni_invalido" };

  const nombreRaw = textoCelda(celdas[cols.afiliado]);
  if (largo(nombreRaw) < LIMITES.nombreAfiliadoMin) return { bloqueo: "nombre_vacio" };

  const diagnostico = cols.diagnostico !== undefined ? textoCelda(celdas[cols.diagnostico]) : "";
  let esConfidencial = false;
  let codigoConfidencial: string | null = null;
  let nombre = nombreRaw;
  if (/\b(hiv|vih)\b/i.test(diagnostico)) {
    esConfidencial = true;
    const separado = separarCodigo(nombreRaw);
    if (separado) {
      codigoConfidencial = separado.codigo;
      nombre = separado.nombre;
    }
    // Sin código acá: si el afiliado ya está en el padrón por DNI se vincula a él; si no
    // existe, la base lo rechaza con codigo_requerido.
  }
  const acotado = recortarTextoLinea(nombre, LIMITES.nombreAfiliadoMax);
  if (acotado.recortado) avisar("texto_largo");
  return { dni: cuitDni.dni, cuil: cuitDni.cuil, nombre: acotado.texto ?? nombre, esConfidencial, codigoConfidencial, diagnostico };
}

// Medicación de la fila; si está vacía y hay diagnóstico, se completa con él (con aviso).
export function leerMedicacion(
  celdas: readonly unknown[],
  cols: MapaColumnasPedidos,
  diagnostico: string,
  avisar: (t: TipoProblemaPedido) => void,
): Medicacion | Bloqueo {
  let med = recortarTextoLinea(celdas[cols.medicacion], LIMITES.descripcionMax);
  let inferida = false;
  if ((!med.texto || largo(med.texto) < LIMITES.descripcionMin) && largo(diagnostico) >= LIMITES.descripcionMin) {
    med = recortarTextoLinea(`Sin detalle (${diagnostico})`, LIMITES.descripcionMax);
    avisar("medicacion_inferida");
    inferida = true;
  }
  if (!med.texto || largo(med.texto) < LIMITES.descripcionMin) return { bloqueo: "medicacion_vacia" };
  if (med.recortado) avisar("texto_largo");
  return { texto: med.texto, recortada: med.recortado, original: med.original, inferida };
}

export const esBloqueo = (x: object): x is Bloqueo => "bloqueo" in x;
