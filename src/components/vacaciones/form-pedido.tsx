"use client";

import { useRef, useState, type FormEvent } from "react";
import { cargarVacacionesPorOtro } from "@/app/(portal)/admin/vacaciones/acciones";
import { pedirVacaciones } from "@/app/(portal)/mi-jornada/vacaciones/acciones";
import { sumarDias } from "@/lib/novedades/fechas";
import { anioDeVacaciones } from "@/lib/vacaciones/calculo";
import { campoConError, exitoConAviso, faltaIngreso } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import type { SaldoVacaciones } from "@/lib/vacaciones/tipos";
import { LIMITES_VACACIONES, validarPedido } from "@/lib/vacaciones/validar";
import { AvisoFaltaIngreso } from "./aviso-falta-ingreso";
import { CajaAviso, type Aviso } from "./resultado";
import { useEnvio } from "./use-envio";
import { VistaPrevia } from "./vista-previa";

type Campo = "persona" | "desde" | "hasta" | "observaciones";

export type PersonaParaCargar = { id: string; nombre: string; saldos: SaldoVacaciones[] };

// Sirve para pedir lo propio (`saldos`) y para que un admin cargue lo de otro (`personas`).
export function FormPedido({
  hoy,
  saldos = [],
  personas,
}: {
  hoy: string;
  saldos?: SaldoVacaciones[];
  personas?: PersonaParaCargar[];
}) {
  const porOtro = personas !== undefined;
  const [perfilId, setPerfilId] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const campoPersona = useRef<HTMLSelectElement>(null);
  const campoDesde = useRef<HTMLInputElement>(null);
  const campoHasta = useRef<HTMLInputElement>(null);
  const campoObservaciones = useRef<HTMLTextAreaElement>(null);
  const [invalido, setInvalido] = useState<Campo | null>(null);
  const { enviando, enviar } = useEnvio();

  const persona = personas?.find((p) => p.id === perfilId);
  const susSaldos = porOtro ? (persona?.saldos ?? []) : saldos;
  const sinIngreso = porOtro && persona !== undefined && faltaIngreso(susSaldos[0]);
  const minimo = porOtro ? `${anioDeVacaciones(hoy)}-10-01` : hoy;
  const maximo = sumarDias(hoy, LIMITES_VACACIONES.diasAdelante);

  const fallar = (texto: string, campo: Campo) => {
    setAviso({ tipo: "error", texto, sinFoco: true });
    setInvalido(campo);
    const campos = { persona: campoPersona, desde: campoDesde, hasta: campoHasta, observaciones: campoObservaciones };
    campos[campo].current?.focus();
  };

  const mandar = (e: FormEvent) => {
    e.preventDefault();
    if (porOtro && !persona) return fallar(T.faltaPersona, "persona");
    const datos = { desde, hasta, observaciones };
    const revisado = validarPedido(datos, hoy, { porOtro });
    if (!revisado.ok) return fallar(revisado.error, campoConError(datos, revisado.error, hoy, { porOtro }));
    setAviso(null);
    setInvalido(null);
    enviar(
      () => (porOtro ? cargarVacacionesPorOtro({ ...datos, perfilId }) : pedirVacaciones(datos)),
      (error) => {
        if (error) return setAviso({ tipo: "error", texto: error });
        setDesde("");
        setHasta("");
        setObservaciones("");
        setAviso({ tipo: "ok", texto: porOtro ? exitoConAviso(T.cargaHecha, sinIngreso) : T.pedidoEnviado });
      },
    );
  };

  return (
    <form onSubmit={mandar} noValidate className="panel max-w-2xl space-y-4" aria-label={porOtro ? T.cargarTitulo : T.pedirTitulo}>
      {porOtro ? null : <h3 className="subtitulo">{T.pedirTitulo}</h3>}
      {personas && (
        <div>
          <label htmlFor="vac-persona" className="mb-1.5 block text-sm font-semibold">
            {T.persona}
          </label>
          <select id="vac-persona" ref={campoPersona} aria-invalid={invalido === "persona"} className="campo min-h-11 w-full" value={perfilId} onChange={(e) => setPerfilId(e.target.value)}>
            <option value="">{T.elegiPersona}</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
      )}
      {sinIngreso && <AvisoFaltaIngreso perfilId={persona.id} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="vac-desde" className="mb-1.5 block text-sm font-semibold">
            {T.desde}
          </label>
          <input
            id="vac-desde"
            ref={campoDesde}
            aria-invalid={invalido === "desde"}
            type="date"
            className="campo min-h-11 w-full"
            min={minimo}
            max={maximo}
            value={desde}
            onChange={(e) => {
              setDesde(e.target.value);
              if (hasta && hasta < e.target.value) setHasta("");
            }}
            required
          />
        </div>
        <div>
          <label htmlFor="vac-hasta" className="mb-1.5 block text-sm font-semibold">
            {T.hasta}
          </label>
          <input
            id="vac-hasta"
            ref={campoHasta}
            aria-invalid={invalido === "hasta"}
            type="date"
            className="campo min-h-11 w-full"
            min={desde || minimo}
            max={maximo}
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            required
          />
        </div>
      </div>
      <VistaPrevia desde={desde} hasta={hasta} saldos={susSaldos} />
      <div>
        <label htmlFor="vac-obs" className="mb-1.5 block text-sm font-semibold">
          {T.observaciones}
        </label>
        <textarea
          id="vac-obs"
          ref={campoObservaciones}
          aria-invalid={invalido === "observaciones"}
          rows={3}
          maxLength={LIMITES_VACACIONES.observacionesMax}
          className="campo"
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
        />
      </div>
      <CajaAviso aviso={aviso} />
      <button type="submit" className="boton min-h-11" disabled={enviando}>
        {enviando ? T.enviando : porOtro ? T.cargar : T.enviarPedido}
      </button>
    </form>
  );
}
