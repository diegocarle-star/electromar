"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { guardarAfiliado } from "@/app/(portal)/coberturas/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import { DatosAfiliado } from "@/components/coberturas/datos-afiliado";
import { estadoInicial, type Estado, type ProgramaEditable } from "@/components/coberturas/estado-afiliado";
import { ProgramasAfiliado } from "@/components/coberturas/programas-afiliado";
import type { Ficha } from "@/lib/coberturas";
import { PROGRAMAS, TEXTOS, type Programa } from "@/lib/coberturas/textos";
import { LIMITES, validarAfiliado } from "@/lib/coberturas/validar";

// Alta y edición de un afiliado. Campos controlados + onSubmit + startTransition.
// Revisa con las mismas reglas que la base; si todo está bien, la acción guarda
// y lleva a la ficha. En el alta no se manda "activo": la base lo deja activo.
export function FormAfiliado({ ficha, volver = null }: { ficha: Ficha | null; volver?: string | null }) {
  const [e, setE] = useState<Estado>(() => estadoInicial(ficha));
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const edita = ficha !== null;

  const cambiar = (cambio: Partial<Estado>) => {
    setE((anterior) => ({ ...anterior, ...cambio }));
    setError(null);
  };
  const cambiarPrograma = (p: Programa, cambio: Partial<ProgramaEditable>) =>
    cambiar({ programas: { ...e.programas, [p]: { ...e.programas[p], ...cambio } } });

  const enviar = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const datos = {
      ...e,
      activo: edita ? e.activo : undefined,
      programas: PROGRAMAS.filter((p) => e.programas[p].marcado).map((p) => ({
        programa: p,
        diagnostico: e.programas[p].diagnostico,
        porcentaje: e.programas[p].porcentaje,
      })),
    };
    const v = validarAfiliado(datos);
    if (!v.ok) {
      setError(v.error);
      return;
    }
    iniciar(async () => {
      const r = await guardarAfiliado(ficha?.id ?? null, datos, volver);
      if (r?.error) setError(r.error);
    });
  };

  return (
    <form onSubmit={enviar} className="max-w-3xl space-y-8" noValidate>
      <p className="aviso aviso-atencion">{TEXTOS.privacidad}</p>

      <DatosAfiliado e={e} cambiar={cambiar} />

      <fieldset className="space-y-3">
        <legend className="subtitulo mb-1">{TEXTOS.codigoConfidencial}</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={e.esConfidencial} onChange={(x) => cambiar({ esConfidencial: x.target.checked })} />
          {TEXTOS.esConfidencial}
        </label>
        {e.esConfidencial && (
          <Campo id="cob-codigo" etiqueta={TEXTOS.codigoConfidencial}>
            <input id="cob-codigo" className="campo max-w-xs" autoComplete="off" maxLength={LIMITES.codigoMax} value={e.codigoConfidencial} onChange={(x) => cambiar({ codigoConfidencial: x.target.value })} />
          </Campo>
        )}
      </fieldset>

      <ProgramasAfiliado programas={e.programas} cambiarPrograma={cambiarPrograma} />

      {edita && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={e.activo} onChange={(x) => cambiar({ activo: x.target.checked })} />
          {TEXTOS.activoCasilla}
        </label>
      )}

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="boton min-h-11" disabled={guardando}>
          {guardando ? TEXTOS.guardando : TEXTOS.guardarAfiliado}
        </button>
        <Link
          href={volver ?? (ficha ? `/coberturas/afiliados/${ficha.id}` : "/coberturas")}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-bordo underline-offset-4 hover:underline"
        >
          {TEXTOS.cancelar}
        </Link>
      </div>
    </form>
  );
}
