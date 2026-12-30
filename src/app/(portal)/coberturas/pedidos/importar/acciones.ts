"use server";

import { exigirCoberturas } from "@/lib/auth";
import { codigoDeErrorPedido } from "@/lib/coberturas/pedidos-textos";
import {
  ERRORES_IMPORTAR_PEDIDOS,
  textoDeCodigoImportarPedido,
} from "@/lib/coberturas/importar-pedidos/textos";
import type { PedidoImportable } from "@/lib/coberturas/importar-pedidos/tipos";
import { validarLotePedidos } from "@/lib/coberturas/importar-pedidos/validar-lote";
import { conEnteEntidadPedidos } from "@/lib/coberturas/importar/con-ente-entidad";
import { ERROR_GENERICO } from "@/lib/coberturas/textos";
import { createClient } from "@/lib/supabase/server";

// Importación histórica de pedidos: recibe lotes limpios desde el navegador y
// llama a cob_importar_pedidos. Todo arranca con exigirCoberturas(). Nunca se
// exportan helpers ni se loguean datos personales: solo códigos de error.

export type ResumenLotePedidos = {
  creados: number;
  sinCambios: number;
  conProblemas: number;
  afiliadosCreados: number;
  drogueriasCreadas: number;
  cotizacionesCreadas: number;
  codigos: Record<string, number>;
};

export type ResultadoLotePedidos = { error: string } | { resumen: ResumenLotePedidos };

const esEntero = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function leerRespuesta(datos: unknown): ResumenLotePedidos | null {
  if (!esObj(datos) || !Array.isArray(datos.problemas)) return null;
  const {
    creados,
    sin_cambios: sinCambios,
    con_problemas: conProblemas,
    afiliados_creados: afiliadosCreados,
    droguerias_creadas: drogueriasCreadas,
    cotizaciones_creadas: cotizacionesCreadas,
  } = datos;
  if (
    !esEntero(creados) ||
    !esEntero(sinCambios) ||
    !esEntero(conProblemas) ||
    !esEntero(afiliadosCreados) ||
    !esEntero(drogueriasCreadas) ||
    !esEntero(cotizacionesCreadas)
  ) {
    return null;
  }
  const codigos: Record<string, number> = {};
  for (const p of datos.problemas) {
    const c = esObj(p) && typeof p.codigo === "string" ? p.codigo : "error_interno";
    codigos[c] = (codigos[c] ?? 0) + 1;
  }
  return { creados, sinCambios, conProblemas, afiliadosCreados, drogueriasCreadas, cotizacionesCreadas, codigos };
}

export async function importarLotePedidos(lote: unknown): Promise<ResultadoLotePedidos> {
  await exigirCoberturas();
  if (!validarLotePedidos(lote)) return { error: ERRORES_IMPORTAR_PEDIDOS.lote_invalido };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_importar_pedidos", {
    // Ente y entidad salen de la obra social de la planilla; la base solo completa vacíos.
    p_lote: conEnteEntidadPedidos(lote as PedidoImportable[]),
  });
  if (error) {
    const codigo =
      Object.keys(ERRORES_IMPORTAR_PEDIDOS).find((c) => error.message.includes(c)) ??
      codigoDeErrorPedido(error.message);
    if (!codigo) console.error("cob_importar_pedidos falló:", error.code ?? "sin código");
    return { error: codigo ? textoDeCodigoImportarPedido(codigo) : ERROR_GENERICO };
  }
  const resumen = leerRespuesta(data);
  return resumen ? { resumen } : { error: ERROR_GENERICO };
}
