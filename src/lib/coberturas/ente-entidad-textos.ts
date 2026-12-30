// Textos de los códigos de error de ente y entidad (los que devuelve cob_guardar_afiliado).
// Aparte de ERRORES_COBERTURAS, como los del circuito del médico y los de pedidos: ningún código
// está contenido en otro (se buscan por texto) ni repite los de los otros mapas.
export const ERRORES_ENTE_ENTIDAD: Record<string, string> = {
  ente_invalido: "Elegí uno de los entes de la lista.",
  entidad_invalida: "Elegí una de las entidades de la lista.",
  ente_entidad_incompleto: "Elegí el ente y la entidad, o dejá los dos sin elegir.",
  entidad_no_corresponde: "Esa entidad no corresponde al ente elegido.",
};

export function codigoDeErrorEnteEntidad(mensaje: string): string | null {
  return Object.keys(ERRORES_ENTE_ENTIDAD).find((c) => mensaje.includes(c)) ?? null;
}
