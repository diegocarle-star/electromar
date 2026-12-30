import type { ResumenLote } from "@/app/(portal)/coberturas/importar/acciones";

export const RESUMEN_VACIO: ResumenLote = { creados: 0, actualizados: 0, sinCambios: 0, conProblemas: 0, notasOmitidas: 0, codigos: {} };

export function sumar(a: ResumenLote, b: ResumenLote): ResumenLote {
  const codigos = { ...a.codigos };
  for (const [codigo, n] of Object.entries(b.codigos)) codigos[codigo] = (codigos[codigo] ?? 0) + n;
  return {
    creados: a.creados + b.creados,
    actualizados: a.actualizados + b.actualizados,
    sinCambios: a.sinCambios + b.sinCambios,
    conProblemas: a.conProblemas + b.conProblemas,
    notasOmitidas: a.notasOmitidas + b.notasOmitidas,
    codigos,
  };
}
