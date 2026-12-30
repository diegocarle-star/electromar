"use client";

import { useRef, useState, type FormEvent } from "react";
import { ajustarVacaciones, guardarConvenio, guardarDiasTrabajados, guardarIngreso } from "@/app/(portal)/admin/vacaciones/acciones";
import { sumarDias } from "@/lib/novedades/fechas";
import { enteroDe } from "@/lib/vacaciones/pantalla";
import { ERRORES_VACACIONES as E, TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import { LIMITES_VACACIONES, sonDiasTrabajadosValidos, validarAjuste, validarIngreso } from "@/lib/vacaciones/validar";
import { CajaAviso, type Aviso } from "./resultado";
import { useEnvio } from "./use-envio";

// Formularios de la ficha. Guardan solo lo que se está escribiendo (`null` =
// mostrar el dato del servidor), así un cambio de otro administrador se ve.
function useFormulario() {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const envio = useEnvio();
  const fallar = (texto: string, campo: { current: HTMLElement | null }) => {
    setAviso({ tipo: "error", texto, sinFoco: true });
    campo.current?.focus();
  };
  const terminar = (exito: string, limpiar: () => void) => (error: string | null) => {
    if (error) return setAviso({ tipo: "error", texto: error });
    limpiar();
    setAviso({ tipo: "ok", texto: exito });
  };
  return { ...envio, aviso, fallar, terminar, limpiarAviso: () => setAviso(null) };
}

export function FormIngreso({ perfilId, fecha, hoy }: { perfilId: string; fecha: string | null; hoy: string }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const f = useFormulario();
  const valor = borrador ?? fecha ?? "";

  const mandar = (e: FormEvent) => {
    e.preventDefault();
    const revisado = validarIngreso(valor, hoy);
    if (!revisado.ok) return f.fallar(revisado.error, campo);
    f.limpiarAviso();
    f.enviar(() => guardarIngreso(perfilId, valor), f.terminar(T.ingresoGuardado, () => setBorrador(null)));
  };

  return (
    <form onSubmit={mandar} noValidate className="panel space-y-3" aria-label={T.fechaIngreso}>
      <label htmlFor="vac-ingreso" className="block text-sm font-semibold">
        {T.fechaIngreso}
      </label>
      <input
        id="vac-ingreso"
        ref={campo}
        type="date"
        className="campo min-h-11 w-full max-w-xs"
        min={LIMITES_VACACIONES.ingresoMinimo}
        max={sumarDias(hoy, LIMITES_VACACIONES.diasAdelante)}
        value={valor}
        onChange={(e) => setBorrador(e.target.value)}
      />
      <CajaAviso aviso={f.aviso} />
      <button type="submit" className="boton min-h-11" disabled={f.enviando}>
        {f.enviando ? T.guardando : T.guardarIngreso}
      </button>
    </form>
  );
}

export function FormConvenio({ perfilId, convenio }: { perfilId: string; convenio: boolean }) {
  const [borrador, setBorrador] = useState<boolean | null>(null);
  const f = useFormulario();
  const marcado = borrador ?? convenio;

  const mandar = (e: FormEvent) => {
    e.preventDefault();
    f.limpiarAviso();
    f.enviar(() => guardarConvenio(perfilId, marcado), f.terminar(T.convenioGuardado, () => setBorrador(null)));
  };

  return (
    <form onSubmit={mandar} className="panel space-y-3" aria-label={T.convenioTitulo}>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0 accent-bordo"
          checked={marcado}
          aria-describedby="vac-convenio-ayuda"
          onChange={(e) => setBorrador(e.target.checked)}
        />
        {T.convenioMarca}
      </label>
      <p id="vac-convenio-ayuda" className="text-sm text-gris">
        {T.convenioAyuda}
      </p>
      <CajaAviso aviso={f.aviso} />
      <button type="submit" className="boton min-h-11" disabled={f.enviando}>
        {f.enviando ? T.guardando : T.guardarConvenio}
      </button>
    </form>
  );
}

export function FormDias({ perfilId, anio, dias, aMano }: { perfilId: string; anio: number; dias: number | null; aMano: boolean }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const f = useFormulario();
  const valor = borrador ?? (dias === null ? "" : String(dias));

  const guardar = (cantidad: number | null, exito: string) => {
    f.limpiarAviso();
    f.enviar(() => guardarDiasTrabajados(perfilId, anio, cantidad), f.terminar(exito, () => setBorrador(null)));
  };
  const mandar = (e: FormEvent) => {
    e.preventDefault();
    const cantidad = enteroDe(valor);
    if (cantidad === null || !sonDiasTrabajadosValidos(cantidad)) return f.fallar(E.dias_invalidos, campo);
    guardar(cantidad, T.diasGuardados);
  };

  return (
    <form onSubmit={mandar} noValidate className="panel space-y-3" aria-label={T.diasTrabajados(anio)}>
      <label htmlFor="vac-dias" className="block text-sm font-semibold">
        {T.diasTrabajados(anio)}
      </label>
      <p className="text-sm text-gris">{T.diasTrabajadosAyuda}</p>
      <input
        id="vac-dias"
        ref={campo}
        type="number"
        inputMode="numeric"
        min={0}
        max={LIMITES_VACACIONES.diasTrabajadosMax}
        className="campo min-h-11 w-32"
        value={valor}
        onChange={(e) => setBorrador(e.target.value)}
      />
      <CajaAviso aviso={f.aviso} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="boton min-h-11" disabled={f.enviando}>
          {f.enviando ? T.guardando : T.guardarDias}
        </button>
        {aMano && (
          <button type="button" className="boton-sec min-h-11" disabled={f.enviando} onClick={() => guardar(null, T.calculoRestaurado)}>
            {T.volverAlCalculo}
          </button>
        )}
      </div>
    </form>
  );
}

export function FormAjuste({ perfilId, anio }: { perfilId: string; anio: number }) {
  const [dias, setDias] = useState("");
  const [motivo, setMotivo] = useState("");
  const campoDias = useRef<HTMLInputElement>(null);
  const campoMotivo = useRef<HTMLTextAreaElement>(null);
  const f = useFormulario();

  const mandar = (e: FormEvent) => {
    e.preventDefault();
    const datos = { perfilId, anio, dias: enteroDe(dias) ?? 0, motivo };
    const revisado = validarAjuste(datos);
    if (!revisado.ok) return f.fallar(revisado.error, revisado.error === E.dias_invalidos ? campoDias : campoMotivo);
    f.limpiarAviso();
    f.enviar(
      () => ajustarVacaciones(datos),
      f.terminar(T.ajusteGuardado, () => {
        setDias("");
        setMotivo("");
      }),
    );
  };

  return (
    <form onSubmit={mandar} noValidate className="panel space-y-3" aria-label={T.nuevoAjuste}>
      <h3 className="subtitulo">{T.nuevoAjuste}</h3>
      <div>
        <label htmlFor="vac-ajuste-dias" className="mb-1.5 block text-sm font-semibold">
          {T.ajusteDias}
        </label>
        {/* Texto y no número: el teclado numérico de iPhone no tiene el signo menos. */}
        <input id="vac-ajuste-dias" ref={campoDias} type="text" autoComplete="off" className="campo min-h-11 w-32" value={dias} onChange={(e) => setDias(e.target.value)} />
      </div>
      <div>
        <label htmlFor="vac-ajuste-motivo" className="mb-1.5 block text-sm font-semibold">
          {T.ajusteMotivo}
        </label>
        <textarea
          id="vac-ajuste-motivo"
          ref={campoMotivo}
          rows={2}
          maxLength={LIMITES_VACACIONES.motivoMax}
          className="campo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
      </div>
      <CajaAviso aviso={f.aviso} />
      <button type="submit" className="boton min-h-11" disabled={f.enviando}>
        {f.enviando ? T.guardando : T.sumarAjuste}
      </button>
    </form>
  );
}
