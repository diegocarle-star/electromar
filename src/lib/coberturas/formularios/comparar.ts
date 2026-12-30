// Compara los medicamentos de un formulario con la medicación anterior
// (medicacion_anterior de cob_formulario_detalle) para que el médico vea de
// un vistazo qué cambia. Función pura.
import type { LineaMedicacionAnterior, MedicacionAnterior, MedicamentoDetalle } from "./tipos";

// sin_dosis_previa: ya la tomaba, pero la cargó el área y no hay dosis con qué comparar.
export type ResultadoComparacion = "nuevo" | "igual" | "cambia" | "sin_dosis_previa";
export type CampoQueCambia = "presentacion" | "dosis_diaria" | "posologia";
export type FilaComparacion = {
  medicamento: MedicamentoDetalle;
  anterior: LineaMedicacionAnterior | null;
  resultado: ResultadoComparacion;
  cambios: CampoQueCambia[];
  // El formulario dice SI y la dosis diaria es la misma, o dice NO y es otra.
  noCoincideCambioDosis: boolean;
};
export type Comparacion = {
  hayAnterior: boolean;
  filas: FilaComparacion[]; // en el orden del formulario
  suspendidos: LineaMedicacionAnterior[]; // estaban antes y no vienen en este formulario
};

// Como private.cob_clave: sin tildes, mayúsculas ni espacios de más.
export const clave = (texto: string) =>
  texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const DOSIS = /^\d+([.,/]\d+)*( ?(mg|mcg|ug|g|gr|ml|ui|iu|u)\b.*)?$/;

// ¿Es claramente la misma droga? Espejo de private.cob_medicacion_misma_droga:
// el nombre completo, solo o seguido de la dosis. Ante la duda, no.
export function esMismaDroga(linea: LineaMedicacionAnterior, nombreGenerico: string, presentacion: string): boolean {
  const nombre = clave(nombreGenerico);
  if (linea.nombre_generico !== null) return clave(linea.nombre_generico) === nombre;
  const descripcion = clave(linea.descripcion);
  if (descripcion === nombre || descripcion === clave(`${nombreGenerico} ${presentacion}`)) return true;
  return descripcion.startsWith(`${nombre} `) && DOSIS.test(descripcion.slice(nombre.length + 1));
}

// Cómo se le pasa una línea vigente a la lectura de recetas con IA: exige que
// todo el texto de la línea esté en la receta, y la presentación de una
// autorizada ("Enalapril 10 mg x 30 comp.") casi nunca está. Va el genérico.
export const descripcionParaIa = (descripcion: string, nombreGenerico: string | null) => nombreGenerico ?? descripcion;

const mismaPresentacion = (l: LineaMedicacionAnterior, m: MedicamentoDetalle) =>
  l.presentacion !== null && clave(l.presentacion) === clave(m.presentacion);

function compararFila(medicamento: MedicamentoDetalle, anterior: LineaMedicacionAnterior | null): FilaComparacion {
  if (!anterior) return { medicamento, anterior, resultado: "nuevo", cambios: [], noCoincideCambioDosis: false };
  if (anterior.dosis_diaria === null) {
    return { medicamento, anterior, resultado: "sin_dosis_previa", cambios: [], noCoincideCambioDosis: false };
  }
  const campos: CampoQueCambia[] = ["presentacion", "dosis_diaria", "posologia"];
  const cambios = campos.filter((c) => clave(anterior[c] ?? "") !== clave(medicamento[c]));
  return {
    medicamento,
    anterior,
    resultado: cambios.length > 0 ? "cambia" : "igual",
    cambios,
    noCoincideCambioDosis: medicamento.cambio_dosis !== cambios.includes("dosis_diaria"),
  };
}

export function compararMedicacion(
  medicamentos: readonly MedicamentoDetalle[],
  anterior: MedicacionAnterior | null,
): Comparacion {
  const libres = new Set(anterior?.lineas ?? []);
  const pareja = new Map<MedicamentoDetalle, LineaMedicacionAnterior>();
  const emparejar = (sirve: (l: LineaMedicacionAnterior, m: MedicamentoDetalle) => boolean) => {
    for (const m of medicamentos) {
      if (pareja.has(m)) continue;
      const linea = [...libres].find((l) => esMismaDroga(l, m.nombre_generico, m.presentacion) && sirve(l, m));
      if (!linea) continue;
      pareja.set(m, linea);
      libres.delete(linea);
    }
  };
  // Primero la misma droga con la misma presentación; después, solo la droga.
  emparejar(mismaPresentacion);
  emparejar(() => true);
  return {
    hayAnterior: libres.size + pareja.size > 0,
    filas: medicamentos.map((m) => compararFila(m, pareja.get(m) ?? null)),
    suspendidos: [...libres],
  };
}
