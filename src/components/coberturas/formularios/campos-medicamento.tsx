"use client";

import { BuscadorAlfaBeta } from "@/components/coberturas/buscador-alfabeta";
import {
  drogaPreferidaAlfaBeta,
  sugerirEnvaseDesdeAlfaBeta,
} from "@/lib/coberturas/alfabeta-tipos";
import {
  NOMBRE_UNIDAD_CONCENTRACION,
  NOMBRE_UNIDAD_DOSIS,
  parsearDecimalDosis,
  rendimientoEnvase,
  UNIDADES_CONCENTRACION,
  UNIDADES_DOSIS,
  type UnidadConcentracion,
  type UnidadDosis,
} from "@/lib/coberturas/dosis";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import type { ErroresMedicamento } from "@/lib/coberturas/formularios/ficha";
import { LIMITES_FORMULARIO as L, type FormularioMedicamento } from "@/lib/coberturas/formularios/validar";

type Props = {
  numero: number;
  valor: FormularioMedicamento;
  errores: ErroresMedicamento;
  puedeQuitar: boolean;
  alCambiar: (cambio: Partial<FormularioMedicamento>) => void;
  alQuitar: () => void;
  idBase: string;
};

function MensajeError({ id, texto }: { id: string; texto?: string }) {
  return (
    <p id={id} className="mt-1 text-sm font-semibold text-error" aria-live="polite">
      {texto}
    </p>
  );
}

// Los datos de un medicamento (texto para el médico + números de dosis y envase
// para que el portal calcule cuántos días cubre cada receta).
export function CamposMedicamento({ numero, valor, errores, puedeQuitar, alCambiar, alQuitar, idBase }: Props) {
  const campo = (nombre: keyof FormularioMedicamento) => ({
    id: `${idBase}-${nombre}`,
    "aria-invalid": errores[nombre] ? true : undefined,
    "aria-describedby": `${idBase}-${nombre}-error`,
  });

  const aDemanda = valor.aDemanda === true;
  const dNum = parsearDecimalDosis(valor.dosisCantidad);
  const eNum = parsearDecimalDosis(valor.envaseCantidad);
  const cNum = parsearDecimalDosis(valor.concentracionValor);
  const vistaPrevia = rendimientoEnvase({
    aDemanda,
    dosisCantidad: typeof dNum === "number" ? dNum : null,
    dosisUnidad: valor.dosisUnidad || null,
    envaseCantidad: typeof eNum === "number" ? eNum : null,
    envaseUnidad: valor.envaseUnidad || null,
    concentracionValor: typeof cNum === "number" ? cNum : null,
    concentracionUnidad: valor.concentracionUnidad || null,
  });

  return (
    <fieldset className="space-y-3 rounded-[12px] border border-linea p-4">
      <legend className="px-1 text-sm font-semibold">{T.medicamento(numero)}</legend>
      <BuscadorAlfaBeta
        id={`${idBase}-alfabeta`}
        compacto
        etiqueta="Autocompletar droga desde Alfa Beta"
        placeholder="Droga, marca comercial o troquel…"
        textoBotonElegir="Completar"
        alElegir={(p) => {
          const droga = drogaPreferidaAlfaBeta(p).slice(0, L.nombreGenericoMax);
          const pres = (p.presentacion ?? [p.potencia, p.unidadPotencia, p.forma].filter(Boolean).join(" ")).slice(0, L.presentacionMax);
          const sug = sugerirEnvaseDesdeAlfaBeta(p);
          const cambio: Partial<FormularioMedicamento> = { nombreGenerico: droga };
          if (pres) cambio.presentacion = pres;
          if (sug.envaseCantidad && sug.envaseUnidad) {
            cambio.envaseCantidad = sug.envaseCantidad;
            cambio.envaseUnidad = sug.envaseUnidad;
          }
          if (sug.concentracionValor && sug.concentracionUnidad) {
            cambio.concentracionValor = sug.concentracionValor;
            cambio.concentracionUnidad = sug.concentracionUnidad;
          }
          alCambiar(cambio);
        }}
      />
      <div>
        <label htmlFor={`${idBase}-nombreGenerico`} className="mb-1.5 block text-sm font-semibold">{T.campoGenerico}</label>
        <input {...campo("nombreGenerico")} className="campo" maxLength={L.nombreGenericoMax} autoComplete="off" value={valor.nombreGenerico} onChange={(e) => alCambiar({ nombreGenerico: e.target.value })} />
        <MensajeError id={`${idBase}-nombreGenerico-error`} texto={errores.nombreGenerico} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idBase}-presentacion`} className="mb-1.5 block text-sm font-semibold">{T.campoPresentacion}</label>
          <input {...campo("presentacion")} className="campo" maxLength={L.presentacionMax} autoComplete="off" value={valor.presentacion} onChange={(e) => alCambiar({ presentacion: e.target.value })} />
          <MensajeError id={`${idBase}-presentacion-error`} texto={errores.presentacion} />
        </div>
        <div>
          <label htmlFor={`${idBase}-dosisDiaria`} className="mb-1.5 block text-sm font-semibold">{T.campoDosis}</label>
          <input {...campo("dosisDiaria")} className="campo" maxLength={L.dosisDiariaMax} autoComplete="off" value={valor.dosisDiaria} onChange={(e) => alCambiar({ dosisDiaria: e.target.value })} />
          <MensajeError id={`${idBase}-dosisDiaria-error`} texto={errores.dosisDiaria} />
        </div>
      </div>

      <div className="space-y-3 rounded-[10px] border border-linea-suave bg-superficie-2 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-oscuro">Cálculo de duración por receta</p>
          <label className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-tinta">
            <input
              type="checkbox"
              className="h-4 w-4 accent-oscuro"
              checked={aDemanda}
              onChange={(e) =>
                alCambiar({
                  aDemanda: e.target.checked,
                  ...(e.target.checked ? { dosisCantidad: "" } : {}),
                })
              }
            />
            {T.campoADemanda}
          </label>
        </div>
        <p className="text-xs text-gris">{T.ayudaCalculoDosis}</p>

        {!aDemanda && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${idBase}-dosisCantidad`} className="mb-1 block text-xs font-semibold">{T.campoDosisCantidad}</label>
              <input
                {...campo("dosisCantidad")}
                className="campo"
                inputMode="decimal"
                placeholder="Ej. 2"
                value={valor.dosisCantidad ?? ""}
                onChange={(e) => alCambiar({ dosisCantidad: e.target.value })}
              />
              <MensajeError id={`${idBase}-dosisCantidad-error`} texto={errores.dosisCantidad} />
            </div>
            <div>
              <label htmlFor={`${idBase}-dosisUnidad`} className="mb-1 block text-xs font-semibold">{T.campoDosisUnidad}</label>
              <select
                {...campo("dosisUnidad")}
                className="campo"
                value={valor.dosisUnidad ?? "comprimidos"}
                onChange={(e) => alCambiar({ dosisUnidad: e.target.value as UnidadDosis })}
              >
                {UNIDADES_DOSIS.map((u) => (
                  <option key={u} value={u}>{NOMBRE_UNIDAD_DOSIS[u]}</option>
                ))}
              </select>
              <MensajeError id={`${idBase}-dosisUnidad-error`} texto={errores.dosisUnidad} />
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idBase}-envaseCantidad`} className="mb-1 block text-xs font-semibold">
              {T.campoEnvaseCantidad}{aDemanda ? " (opcional)" : ""}
            </label>
            <input
              {...campo("envaseCantidad")}
              className="campo"
              inputMode="decimal"
              placeholder="Ej. 30, 120 o 300"
              value={valor.envaseCantidad ?? ""}
              onChange={(e) => alCambiar({ envaseCantidad: e.target.value })}
            />
            <MensajeError id={`${idBase}-envaseCantidad-error`} texto={errores.envaseCantidad} />
          </div>
          <div>
            <label htmlFor={`${idBase}-envaseUnidad`} className="mb-1 block text-xs font-semibold">{T.campoEnvaseUnidad}</label>
            <select
              {...campo("envaseUnidad")}
              className="campo"
              value={valor.envaseUnidad ?? "comprimidos"}
              onChange={(e) => alCambiar({ envaseUnidad: e.target.value as UnidadDosis })}
            >
              {UNIDADES_DOSIS.map((u) => (
                <option key={u} value={u}>{NOMBRE_UNIDAD_DOSIS[u]}</option>
              ))}
            </select>
            <MensajeError id={`${idBase}-envaseUnidad-error`} texto={errores.envaseUnidad} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idBase}-concentracionValor`} className="mb-1 block text-xs font-semibold">{T.campoConcValor}</label>
            <input
              {...campo("concentracionValor")}
              className="campo"
              inputMode="decimal"
              placeholder="Ej. 50 o 100"
              value={valor.concentracionValor ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                alCambiar({
                  concentracionValor: v,
                  ...(v.trim() === ""
                    ? { concentracionUnidad: "" }
                    : !valor.concentracionUnidad
                      ? { concentracionUnidad: "mg" }
                      : {}),
                });
              }}
            />
            <MensajeError id={`${idBase}-concentracionValor-error`} texto={errores.concentracionValor} />
          </div>
          <div>
            <label htmlFor={`${idBase}-concentracionUnidad`} className="mb-1 block text-xs font-semibold">{T.campoConcUnidad}</label>
            <select
              id={`${idBase}-concentracionUnidad`}
              className="campo"
              value={valor.concentracionUnidad ?? ""}
              onChange={(e) => {
                const u = e.target.value as UnidadConcentracion | "";
                alCambiar({
                  concentracionUnidad: u,
                  ...(u === "" ? { concentracionValor: "" } : {}),
                });
              }}
            >
              <option value="">Sin especificar</option>
              {UNIDADES_CONCENTRACION.map((u) => (
                <option key={u} value={u}>{NOMBRE_UNIDAD_CONCENTRACION[u]}</option>
              ))}
            </select>
          </div>
        </div>

        {vistaPrevia && (
          <p className={`text-xs font-semibold ${vistaPrevia.dias !== null ? "text-verde-texto" : "text-gris"}`}>
            {vistaPrevia.texto}
          </p>
        )}
      </div>

      <fieldset aria-describedby={`${idBase}-cambioDosis-error`}>
        <legend className="mb-1.5 text-sm font-semibold">{T.campoCambioDosis}</legend>
        <div className="flex gap-6">
          {([[true, T.si], [false, T.no]] as const).map(([opcion, texto]) => (
            <label key={texto} className="inline-flex items-center gap-2">
              <input type="radio" name={`${idBase}-cambioDosis`} className="h-4 w-4 accent-oscuro" checked={valor.cambioDosis === opcion} onChange={() => alCambiar({ cambioDosis: opcion })} />
              {texto}
            </label>
          ))}
        </div>
        <MensajeError id={`${idBase}-cambioDosis-error`} texto={errores.cambioDosis} />
      </fieldset>
      <div>
        <label htmlFor={`${idBase}-posologia`} className="mb-1.5 block text-sm font-semibold">{T.campoPosologia}</label>
        <textarea {...campo("posologia")} className="campo" rows={2} maxLength={L.posologiaMax} value={valor.posologia} onChange={(e) => alCambiar({ posologia: e.target.value })} />
        <MensajeError id={`${idBase}-posologia-error`} texto={errores.posologia} />
      </div>
      {puedeQuitar && (
        <button type="button" className="boton-sec chico" onClick={alQuitar} aria-label={`${T.quitarMedicamento}: ${T.medicamento(numero)}`}>
          {T.quitarMedicamento}
        </button>
      )}
    </fieldset>
  );
}
