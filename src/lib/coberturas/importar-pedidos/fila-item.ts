// Datos complementarios del afiliado que trae la fila.
import { normalizarObraSocial } from "../importar/obras-sociales";
import { LIMITES } from "../validar";
import type { MapaColumnasPedidos } from "./hojas";
import type { Libro } from "./notas";
import { parsearCuilDni, recortarTextoLinea } from "./parsear";
import { textoCelda } from "./planilla";
import type { AfiliadoMinimoImportable } from "./tipos";

const MAX_SSS = 80;
const MAX_AUTORIZADO_POR = 120;

export type DatosComplementarios = {
  obraSocial: string | null;
  plan: string | null;
  cuilTitular: string | null;
  provincia: string | null;
  localidad: string | null;
  situacionSss: string | null;
  autorizadoPor: string | null;
};

// Texto acotado: si entra completo la columna queda guardada; si se recorta, se copia entera a observaciones.
function textoAcotado(celdas: readonly unknown[], columna: number | undefined, max: number, libro: Libro): string | null {
  if (columna === undefined) return null;
  const r = recortarTextoLinea(celdas[columna], max);
  if (r.texto !== null && !r.recortado) libro.consumir(columna);
  return r.texto;
}

export function leerDatosComplementarios(celdas: readonly unknown[], cols: MapaColumnasPedidos, libro: Libro): DatosComplementarios {
  const obraTexto = cols.obraSocial !== undefined ? textoCelda(celdas[cols.obraSocial]) : "";
  const obra = normalizarObraSocial(obraTexto);
  if (obra.tipo !== "vacia" && obra.nota) libro.nota("", obra.nota);
  libro.consumir(cols.obraSocial);

  const titular = cols.cuitTitular !== undefined ? parsearCuilDni(celdas[cols.cuitTitular]) : null;
  if (titular?.cuil || (cols.cuitTitular !== undefined && textoCelda(celdas[cols.cuitTitular]) === "")) libro.consumir(cols.cuitTitular);

  if (cols.operador !== undefined) {
    libro.nota("Operador", textoCelda(celdas[cols.operador]));
    libro.consumir(cols.operador);
  }
  return {
    obraSocial: obra.tipo === "conocida" ? obra.nombre : null,
    plan: obra.tipo === "conocida" ? obra.plan : null,
    cuilTitular: titular?.cuil ?? null,
    provincia: textoAcotado(celdas, cols.provincia, LIMITES.provinciaMax, libro),
    localidad: textoAcotado(celdas, cols.localidad, LIMITES.localidadMax, libro),
    situacionSss: textoAcotado(celdas, cols.situacionSss, MAX_SSS, libro),
    autorizadoPor: textoAcotado(celdas, cols.autorizaCompra, MAX_AUTORIZADO_POR, libro),
  };
}

export function armarAfiliado(
  base: Pick<AfiliadoMinimoImportable, "cuil" | "apellido_nombre" | "es_confidencial" | "codigo_confidencial" | "circuito">,
  extra: DatosComplementarios,
): AfiliadoMinimoImportable {
  return {
    ...base,
    cuil_titular: extra.cuilTitular,
    obra_social: extra.obraSocial,
    plan: extra.plan,
    provincia: extra.provincia,
    localidad: extra.localidad,
    activo: true,
  };
}
