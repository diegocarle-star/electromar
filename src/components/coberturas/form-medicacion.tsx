import type { FormEvent } from "react";
import { BuscadorAlfaBeta } from "@/components/coberturas/buscador-alfabeta";
import { drogaPreferidaAlfaBeta } from "@/lib/coberturas/alfabeta-tipos";
import { TEXTOS } from "@/lib/coberturas/textos";
import { LIMITES } from "@/lib/coberturas/validar";

export type BorradorMedicacion = { id: number | null; drogaId: string; descripcion: string; cantidad: string };

// Alta y edición de una línea de medicación.
export function FormMedicacion({
  borrador,
  drogas,
  ocupado,
  alEnviar,
  alCambiar,
  alElegirDroga,
  alCancelar,
}: {
  borrador: BorradorMedicacion;
  drogas: { id: number; texto: string }[];
  ocupado: boolean;
  alEnviar: (e: FormEvent<HTMLFormElement>) => void;
  alCambiar: (cambio: Partial<BorradorMedicacion>) => void;
  alElegirDroga: (valor: string) => void;
  alCancelar: () => void;
}) {
  return (
    <form onSubmit={alEnviar} className="space-y-3 rounded-[var(--radius-medio)] border border-linea-suave p-4" noValidate>
      <h4 className="font-semibold">{borrador.id === null ? TEXTOS.agregarMedicacion : TEXTOS.editarMedicacion}</h4>
      <BuscadorAlfaBeta
        id="cob-med-alfabeta"
        compacto
        etiqueta="Buscar en Alfa Beta"
        placeholder="Droga, marca comercial o troquel…"
        textoBotonElegir="Usar"
        alElegir={(p) => {
          const desc = [drogaPreferidaAlfaBeta(p), p.presentacion].filter(Boolean).join(" ").slice(0, LIMITES.descripcionMax);
          alCambiar({ descripcion: desc });
        }}
      />
      <div>
        <label htmlFor="cob-med-droga" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.campoDroga}
        </label>
        <select id="cob-med-droga" className="campo" value={borrador.drogaId} onChange={(e) => alElegirDroga(e.target.value)}>
          <option value="">{TEXTOS.sinDroga}</option>
          {drogas.map((d) => (
            <option key={d.id} value={d.id}>
              {d.texto}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="cob-med-descripcion" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.campoDescripcion}
        </label>
        <input
          id="cob-med-descripcion"
          className="campo"
          maxLength={LIMITES.descripcionMax}
          value={borrador.descripcion}
          onChange={(e) => alCambiar({ descripcion: e.target.value })}
        />
      </div>
      <div>
        <label htmlFor="cob-med-cantidad" className="mb-1.5 block text-sm font-semibold">
          {TEXTOS.campoCantidad}
        </label>
        <input
          id="cob-med-cantidad"
          className="campo max-w-[10rem]"
          inputMode="decimal"
          value={borrador.cantidad}
          onChange={(e) => alCambiar({ cantidad: e.target.value })}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton" disabled={ocupado}>
          {ocupado ? TEXTOS.guardando : TEXTOS.guardarMedicacion}
        </button>
        <button type="button" className="boton-sec" onClick={() => alCancelar()}>
          {TEXTOS.cancelar}
        </button>
      </div>
    </form>
  );
}
