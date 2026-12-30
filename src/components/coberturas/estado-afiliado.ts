import type { Ficha } from "@/lib/coberturas";
import { PROGRAMAS, type Programa } from "@/lib/coberturas/textos";

export type ProgramaEditable = { marcado: boolean; diagnostico: string; porcentaje: string };

export type Estado = {
  dni: string;
  cuil: string;
  cuilTitular: string;
  apellidoNombre: string;
  esConfidencial: boolean;
  codigoConfidencial: string;
  condicion: string;
  ente: string;
  entidad: string;
  plan: string;
  provincia: string;
  localidad: string;
  circuito: string;
  lugarRetiro: string;
  activo: boolean;
  notas: string;
  programas: Record<Programa, ProgramaEditable>;
};

export function estadoInicial(f: Ficha | null): Estado {
  const programas = Object.fromEntries(
    PROGRAMAS.map((p) => {
      const actual = f?.programas.find((x) => x.programa === p);
      return [p, { marcado: Boolean(actual), diagnostico: actual?.diagnostico ?? "", porcentaje: actual?.porcentaje?.toString() ?? "" }];
    }),
  ) as Record<Programa, ProgramaEditable>;
  return {
    dni: f?.dni ?? "",
    cuil: f?.cuil ?? "",
    cuilTitular: f?.cuilTitular ?? "",
    apellidoNombre: f?.apellidoNombre ?? "",
    esConfidencial: f?.esConfidencial ?? false,
    codigoConfidencial: f?.codigoConfidencial ?? "",
    condicion: f?.condicion ?? "",
    ente: f?.ente ?? "",
    entidad: f?.entidad ?? "",
    plan: f?.plan ?? "",
    provincia: f?.provincia ?? "",
    localidad: f?.localidad ?? "",
    circuito: f?.circuito ?? "estandar",
    lugarRetiro: f?.lugarRetiro ?? "",
    activo: f?.activo ?? true,
    notas: f?.notas ?? "",
    programas,
  };
}
