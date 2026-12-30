// Suma ente y entidad a un lote de los importadores, a partir de la obra social que ya sacó
// la planilla (OSFOT, OSCEP, OSYC, EMINENTE, OSMITA o nada). Las reglas están en
// `ente-entidad.ts`; acá solo se aplican a cada afiliado. Se llama en el servidor, después de
// validar el lote que armó el navegador (que sigue con las claves de siempre). La base los usa
// solo al crear al afiliado o si los tenía vacíos: nunca pisa lo cargado.
import { enteEntidadDeObraSocial } from "../ente-entidad";
import type { PedidoImportable } from "../importar-pedidos/tipos";
import type { AfiliadoImportable } from "./tipos";

export function conEnteEntidadPadron(lote: readonly AfiliadoImportable[]) {
  return lote.map((a) => ({ ...a, ...enteEntidadDeObraSocial(a.obra_social) }));
}

export function conEnteEntidadPedidos(lote: readonly PedidoImportable[]) {
  return lote.map((p) => ({ ...p, afiliado: { ...p.afiliado, ...enteEntidadDeObraSocial(p.afiliado.obra_social) } }));
}
