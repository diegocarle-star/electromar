// Normalización de la columna OBRA SOCIAL. El Excel mezcla en una sola celda
// la obra social, el plan, aclaraciones y fechas ("OSFOT ACCESMED (TURF 11/25)").
// Los mapas de abajo son los que se editan para sumar una obra social, un
// alias (error de tipeo frecuente) o un plan.
import { clave } from "./texto";

export const OBRAS_SOCIALES_CONOCIDAS: readonly { nombre: string; alias: readonly string[] }[] = [
  { nombre: "OSFOT", alias: ["OSFOT", "OFSFOT", "OSFTO"] },
  { nombre: "OSMITA", alias: ["OSMITA"] },
  { nombre: "OSYC", alias: ["OSYC"] },
  { nombre: "EMINENTE", alias: ["EMINENTE"] },
  { nombre: "OSCEP", alias: ["OSCEP"] },
];

export const PLANES_CONOCIDOS: readonly { plan: string; alias: readonly string[] }[] = [
  { plan: "ACCESMED", alias: ["ACCESMED", "ACCEDMED", "ACCED MED", "ACCES MED"] },
  { plan: "RG", alias: ["RG"] },
  { plan: "MT", alias: ["MT"] },
  { plan: "SERV DOM", alias: ["SERV DOM"] },
];

export type ObraSocialNormalizada =
  | { tipo: "vacia" }
  | { tipo: "desconocida"; nota: string }
  | { tipo: "conocida"; nombre: string; plan: string | null; nota: string | null };

const NOTA = "Obra social en el padrón: ";

// Primera aparición de un plan conocido (aunque venga entre paréntesis).
function buscarPlan(resto: string): { plan: string; sinPlan: string } | null {
  let mejor: { plan: string; desde: number; hasta: number } | null = null;
  for (const { plan, alias } of PLANES_CONOCIDOS) {
    for (const a of alias) {
      const m = new RegExp(`(?<![A-Z0-9])${a}(?![A-Z0-9])`).exec(resto);
      if (m && (!mejor || m.index < mejor.desde)) mejor = { plan, desde: m.index, hasta: m.index + a.length };
    }
  }
  if (!mejor) return null;
  return { plan: mejor.plan, sinPlan: resto.slice(0, mejor.desde) + resto.slice(mejor.hasta) };
}

export function normalizarObraSocial(celda: string): ObraSocialNormalizada {
  const crudo = celda.replace(/\s+/g, " ").trim();
  const c = clave(crudo);
  if (c === "") return { tipo: "vacia" };
  const primera = /^[A-Z0-9]+/.exec(c)?.[0] ?? "";
  const conocida = OBRAS_SOCIALES_CONOCIDAS.find((o) => o.alias.includes(primera));
  if (!conocida) return { tipo: "desconocida", nota: NOTA + crudo };

  const resto = c.slice(primera.length);
  const conPlan = buscarPlan(resto);
  // Lo que queda sin la obra social ni el plan: si es solo signos, no hay nada que anotar.
  const sobrante = (conPlan?.sinPlan ?? resto).replace(/[\s()\-.,]/g, "");
  return {
    tipo: "conocida",
    nombre: conocida.nombre,
    plan: conPlan?.plan ?? null,
    nota: sobrante === "" ? null : NOTA + crudo,
  };
}
