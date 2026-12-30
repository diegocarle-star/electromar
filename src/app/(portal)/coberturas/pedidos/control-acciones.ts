"use server";

import { exigirCoberturas } from "@/lib/auth";
import { validarConsultaControl, type ControlItem } from "@/lib/coberturas/control-droga";
import { controlarMedicacion } from "@/lib/coberturas/control-droga-lectura";
import { TEXTOS_CONTROL } from "@/lib/coberturas/control-droga-textos";

// Control de la droga de los ítems del pedido nuevo contra el formulario autorizado.
// Solo lectura, avisa y deja seguir. La descripción de la medicación viaja solo en
// el cuerpo de la Server Action (nunca en la URL ni en logs; logging.serverFunctions
// está apagado en next.config.ts).

export type ResultadoControl = { ok: true; controles: ControlItem[] } | { ok: false; error: string };

export async function controlarItemsPedido(consulta: unknown): Promise<ResultadoControl> {
  await exigirCoberturas();
  const valida = validarConsultaControl(consulta);
  if (!valida) return { ok: false, error: TEXTOS_CONTROL.noSePudo };
  const controles = await controlarMedicacion(valida.afiliadoId, valida.items);
  return controles ? { ok: true, controles } : { ok: false, error: TEXTOS_CONTROL.noSePudo };
}
