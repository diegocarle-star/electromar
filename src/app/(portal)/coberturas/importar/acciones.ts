"use server";

import { createClient } from "@/lib/supabase/server";
import { exigirCoberturas } from "@/lib/auth";
import { ERROR_GENERICO } from "@/lib/coberturas/textos";
import { conEnteEntidadPadron } from "@/lib/coberturas/importar/con-ente-entidad";
import type { AfiliadoImportable } from "@/lib/coberturas/importar/tipos";
import { validarLote } from "@/lib/coberturas/importar/validar-lote";
import { ERRORES_IMPORTACION, textoDeCodigo } from "@/lib/coberturas/importar/textos";

// Importación del padrón: recibe un lote de afiliados ya ordenados por el
// navegador (que leyó el Excel) y llama a cob_importar_padron, que vuelve a
// validar todo. Arranca con exigirCoberturas() (el permiso, no ser admin).
// Nunca se loguea nada de los datos: solo códigos.

export type ResumenLote = {
  creados: number;
  actualizados: number;
  sinCambios: number;
  conProblemas: number;
  notasOmitidas: number;
  // Cuántos afiliados fallaron por cada motivo (el texto de cada código está en el navegador).
  codigos: Record<string, number>;
};
export type ResultadoLote = { error: string } | { resumen: ResumenLote };

const esNumero = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// No se exporta: en un archivo "use server", todo lo exportado se puede llamar desde el navegador.
function leerRespuesta(datos: unknown): ResumenLote | null {
  if (!esObjeto(datos) || !Array.isArray(datos.problemas)) return null;
  const { creados, actualizados, sin_cambios: sinCambios, con_problemas: conProblemas, notas_omitidas: notasOmitidas } = datos;
  if (![creados, actualizados, sinCambios, conProblemas, notasOmitidas].every(esNumero)) return null;
  const codigos: Record<string, number> = {};
  for (const problema of datos.problemas) {
    const codigo = esObjeto(problema) && typeof problema.codigo === "string" ? problema.codigo : "error_interno";
    codigos[codigo] = (codigos[codigo] ?? 0) + 1;
  }
  return { creados, actualizados, sinCambios, conProblemas, notasOmitidas, codigos } as ResumenLote;
}

export async function importarLote(lote: unknown): Promise<ResultadoLote> {
  await exigirCoberturas();
  if (!validarLote(lote)) return { error: ERRORES_IMPORTACION.lote_invalido };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_importar_padron", {
    // Ente y entidad salen de la obra social de la planilla; la base solo completa vacíos.
    p_lote: conEnteEntidadPadron(lote as AfiliadoImportable[]),
  });
  if (error) {
    const codigo = Object.keys(ERRORES_IMPORTACION).concat("no_autorizado").find((c) => error.message.includes(c));
    if (!codigo) console.error("cob_importar_padron falló:", error.code ?? "sin código");
    return { error: codigo ? textoDeCodigo(codigo) : ERROR_GENERICO };
  }
  const resumen = leerRespuesta(data);
  return resumen ? { resumen } : { error: ERROR_GENERICO };
}
