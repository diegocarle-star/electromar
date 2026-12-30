import { Campo } from "@/components/coberturas/campo-formulario";
import type { ProgramaEditable } from "@/components/coberturas/estado-afiliado";
import { NOMBRE_PROGRAMA, PROGRAMAS, TEXTOS, type Programa } from "@/lib/coberturas/textos";
import { LIMITES } from "@/lib/coberturas/validar";

// Programas del afiliado: casilla por programa y, si está marcado, diagnóstico (y % en 70/40).
export function ProgramasAfiliado({
  programas,
  cambiarPrograma,
}: {
  programas: Record<Programa, ProgramaEditable>;
  cambiarPrograma: (p: Programa, cambio: Partial<ProgramaEditable>) => void;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="subtitulo mb-1">{TEXTOS.fichaProgramas}</legend>
      <p className="text-sm text-gris">{TEXTOS.programasAyuda}</p>
      {PROGRAMAS.map((p) => (
        <div key={p} className="rounded-[var(--radius-medio)] border border-linea-suave px-3 py-2">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={programas[p].marcado} onChange={(x) => cambiarPrograma(p, { marcado: x.target.checked })} />
            {NOMBRE_PROGRAMA[p]}
          </label>
          {programas[p].marcado && (
            <div className="mb-2 grid gap-3 sm:grid-cols-2">
              <Campo id={`cob-diag-${p}`} etiqueta={TEXTOS.diagnostico}>
                <input id={`cob-diag-${p}`} className="campo" maxLength={LIMITES.diagnosticoMax} value={programas[p].diagnostico} onChange={(x) => cambiarPrograma(p, { diagnostico: x.target.value })} />
              </Campo>
              {p === "cobertura_70_40" && (
                <Campo id="cob-porcentaje" etiqueta={TEXTOS.porcentaje}>
                  <input id="cob-porcentaje" className="campo max-w-[8rem]" inputMode="numeric" value={programas[p].porcentaje} onChange={(x) => cambiarPrograma(p, { porcentaje: x.target.value })} />
                </Campo>
              )}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
