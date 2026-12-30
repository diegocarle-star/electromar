import type { FormEvent } from "react";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import { NOMBRE_RECUPERO_SUR, RECUPEROS_SUR, TEXTOS } from "@/lib/coberturas/textos";

export type BorradorDroga = {
  id: number | null;
  nombre: string;
  presentacion: string;
  recuperoSur: string;
  permiteAlternativo: boolean;
  precioGuia: string;
  precioMisValidaciones: string;
  activo: boolean;
  alfabetaRegistro: number | null;
};

// Alta y edición de una droga del vademécum.
export function FormDroga({
  borrador,
  error,
  guardando,
  iaHabilitada = false,
  consultandoIa = false,
  avisoIa = null,
  alSugerirSur,
  alEnviar,
  alCambiar,
  alCancelar,
}: {
  borrador: BorradorDroga;
  error: string | null;
  guardando: boolean;
  iaHabilitada?: boolean;
  consultandoIa?: boolean;
  avisoIa?: string | null;
  alSugerirSur?: () => void;
  alEnviar: (e: FormEvent<HTMLFormElement>) => void;
  alCambiar: (cambio: Partial<BorradorDroga>) => void;
  alCancelar: () => void;
}) {
  return (
    <form onSubmit={alEnviar} className="panel space-y-4" noValidate>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{borrador.id === null ? TEXTOS.agregarDroga : TEXTOS.editarDroga}</h4>
        {iaHabilitada && alSugerirSur ? (
          <button
            type="button"
            className="boton-sec chico"
            disabled={guardando || consultandoIa || borrador.nombre.trim().length < 2}
            onClick={alSugerirSur}
          >
            {consultandoIa ? TEXTOS_IA.procesando : TEXTOS_IA.sugerirSurBtn}
          </button>
        ) : (
          <span className="text-xs text-gris">{TEXTOS_IA.noConfiguradaAviso}</span>
        )}
      </div>
      {avisoIa && <p className="aviso aviso-ok text-xs">{avisoIa}</p>}
      {borrador.alfabetaRegistro !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 px-3 py-2 text-xs">
          <span className="text-tinta">
            Vinculada a <strong>Alfa Beta Reg. {borrador.alfabetaRegistro}</strong> — el precio guía se actualiza solo en cada sincronización.
          </span>
          <button
            type="button"
            className="boton-sec chico"
            onClick={() => alCambiar({ alfabetaRegistro: null })}
          >
            Desvincular
          </button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="cob-droga-nombre" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS.campoNombre}
          </label>
          <input id="cob-droga-nombre" className="campo" maxLength={120} value={borrador.nombre} onChange={(e) => alCambiar({ nombre: e.target.value })} />
        </div>
        <div>
          <label htmlFor="cob-droga-presentacion" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS.campoPresentacion}
          </label>
          <input id="cob-droga-presentacion" className="campo" maxLength={120} value={borrador.presentacion} onChange={(e) => alCambiar({ presentacion: e.target.value })} />
        </div>
        <div>
          <label htmlFor="cob-droga-sur" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS.campoRecuperoSur}
          </label>
          <select id="cob-droga-sur" className="campo" value={borrador.recuperoSur} onChange={(e) => alCambiar({ recuperoSur: e.target.value })}>
            {RECUPEROS_SUR.map((r) => (
              <option key={r} value={r}>
                {NOMBRE_RECUPERO_SUR[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col justify-end gap-1">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={borrador.permiteAlternativo} onChange={(e) => alCambiar({ permiteAlternativo: e.target.checked })} />
            {TEXTOS.campoPermiteAlternativo}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-oscuro" checked={borrador.activo} onChange={(e) => alCambiar({ activo: e.target.checked })} />
            {TEXTOS.campoActivo}
          </label>
        </div>
        <div>
          <label htmlFor="cob-droga-guia" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS.campoPrecioGuia}
          </label>
          <input id="cob-droga-guia" className="campo max-w-[12rem]" inputMode="decimal" value={borrador.precioGuia} onChange={(e) => alCambiar({ precioGuia: e.target.value })} />
        </div>
        <div>
          <label htmlFor="cob-droga-mv" className="mb-1.5 block text-sm font-semibold">
            {TEXTOS.campoPrecioMisValidaciones}
          </label>
          <input id="cob-droga-mv" className="campo max-w-[12rem]" inputMode="decimal" value={borrador.precioMisValidaciones} onChange={(e) => alCambiar({ precioMisValidaciones: e.target.value })} />
        </div>
      </div>
      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton" disabled={guardando || consultandoIa}>
          {guardando ? TEXTOS.guardando : TEXTOS.guardarDroga}
        </button>
        <button type="button" className="boton-sec" onClick={() => alCancelar()} disabled={guardando}>
          {TEXTOS.cancelar}
        </button>
      </div>
    </form>
  );
}
