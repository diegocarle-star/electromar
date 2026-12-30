"use client";

import { useState, useTransition, type FormEvent } from "react";
import { anularTarea, cambiarEmpresa, cambiarPlazo } from "@/app/(portal)/admin/tareas/acciones";
import { EMPRESAS, NOMBRE_EMPRESA, SIN_EMPRESA, TEXTOS, type Empresa } from "@/lib/tareas/textos";
import { largo, LIMITES, validarMotivo, validarPlazo } from "@/lib/tareas/validar";

type Modo = "botones" | "plazo" | "anular" | "empresa";

// Acciones del admin sobre una tarea abierta: cambiar el plazo (queda en el
// historial) y anularla (con motivo). Una tarea que ya venció no cambia de
// plazo (`vencida`): se habilita con FormHabilitar, que va aparte. Campos
// controlados + onSubmit.
// `plazoActual` y `minimo` vienen armados del servidor ("AAAA-MM-DDTHH:MM",
// hora de Argentina).
export function AccionesAdmin({
  tareaId,
  plazoActual,
  minimo,
  vencida = false,
  empresaActual,
}: {
  tareaId: number;
  plazoActual: string;
  minimo: string;
  vencida?: boolean;
  empresaActual: Empresa | null;
}) {
  const [modo, setModo] = useState<Modo>("botones");
  const [vence, setVence] = useState(plazoActual);
  const [empresa, setEmpresa] = useState<string>(empresaActual ?? "");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const volver = () => {
    setModo("botones");
    setError(null);
  };

  const enviarPlazo = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problema = validarPlazo(vence, new Date());
    if (problema) return setError(problema);
    setError(null);
    iniciar(async () => {
      const r = await cambiarPlazo(tareaId, vence);
      if (r?.error) setError(r.error);
      else setModo("botones");
    });
  };

  const enviarEmpresa = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    iniciar(async () => {
      const r = await cambiarEmpresa(tareaId, empresa);
      if (r?.error) setError(r.error);
      else setModo("botones");
    });
  };

  const enviarAnulacion = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const problema = validarMotivo(motivo);
    if (problema) return setError(problema);
    setError(null);
    iniciar(async () => {
      const r = await anularTarea(tareaId, motivo);
      if (r?.error) setError(r.error);
    });
  };

  return (
    <div className="space-y-4">
      {modo === "botones" && (
        <div className="flex flex-wrap gap-3">
          {!vencida && (
            <button type="button" className="boton-sec min-h-11" onClick={() => setModo("plazo")}>
              {TEXTOS.cambiarPlazo}
            </button>
          )}
          <button
            type="button"
            className="boton-sec min-h-11"
            onClick={() => {
              setEmpresa(empresaActual ?? "");
              setModo("empresa");
            }}
          >
            {TEXTOS.cambiarEmpresa}
          </button>
          <button type="button" className="boton-sec min-h-11" onClick={() => setModo("anular")}>
            {TEXTOS.anular}
          </button>
        </div>
      )}

      {modo === "empresa" && (
        <form onSubmit={enviarEmpresa} className="max-w-md space-y-3" noValidate>
          <div>
            <label htmlFor="nueva-empresa" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.etiquetaNuevaEmpresa}
            </label>
            <select
              id="nueva-empresa"
              className="campo"
              value={empresa}
              onChange={(e) => {
                setEmpresa(e.target.value);
                if (error) setError(null);
              }}
            >
              <option value="">{SIN_EMPRESA}</option>
              {EMPRESAS.map((e) => (
                <option key={e} value={e}>
                  {NOMBRE_EMPRESA[e]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11" disabled={guardando || empresa === (empresaActual ?? "")}>
              {guardando ? TEXTOS.guardando : TEXTOS.guardarEmpresa}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={volver}>
              {TEXTOS.cancelar}
            </button>
          </div>
        </form>
      )}

      {modo === "plazo" && (
        <form onSubmit={enviarPlazo} className="max-w-md space-y-3" noValidate>
          <div>
            <label htmlFor="nuevo-plazo" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.etiquetaNuevoPlazo}
            </label>
            <input
              id="nuevo-plazo"
              type="datetime-local"
              className="campo"
              min={minimo}
              value={vence}
              onChange={(e) => {
                setVence(e.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11" disabled={guardando}>
              {guardando ? TEXTOS.guardando : TEXTOS.guardarPlazo}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={volver}>
              {TEXTOS.cancelar}
            </button>
          </div>
        </form>
      )}

      {modo === "anular" && (
        <form onSubmit={enviarAnulacion} className="max-w-2xl space-y-3" noValidate>
          <p className="aviso aviso-atencion">
            {TEXTOS.ayudaAnular} {TEXTOS.privacidad}
          </p>
          <div>
            <label htmlFor="motivo-anulacion" className="mb-1.5 block text-sm font-semibold">
              {TEXTOS.etiquetaMotivoAnulacion}
            </label>
            <textarea
              id="motivo-anulacion"
              rows={3}
              className="campo"
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (error) setError(null);
              }}
              aria-describedby="motivo-anulacion-ayuda"
            />
            <p id="motivo-anulacion-ayuda" className="mt-1.5 text-right text-sm text-gris">
              {largo(motivo)}/{LIMITES.motivoMax}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11" disabled={guardando}>
              {guardando ? TEXTOS.guardando : TEXTOS.confirmarAnular}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={volver}>
              {TEXTOS.cancelar}
            </button>
          </div>
        </form>
      )}

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>
    </div>
  );
}
