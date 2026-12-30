"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { anularAviso, confirmarVisto, decidirAviso } from "@/app/(portal)/avisos-directos/acciones";
import { accionDisponible, campoConError, errorTrasEditar, type AccionConfirmada } from "@/lib/avisos-directos/pantalla";
import { ERRORES_AVISOS_DIRECTOS as E, TEXTOS_AVISOS_DIRECTOS as T } from "@/lib/avisos-directos/textos";
import { LIMITES_AVISOS_DIRECTOS } from "@/lib/avisos-directos/validar";
import type { TipoAviso } from "@/lib/avisos-directos/tipos";
import { CLASE_TIPO } from "./tipo-aviso";
import { useEnvio } from "./use-envio";

const NOMBRE: Record<AccionConfirmada, string> = { aprobar: T.aprobar, rechazar: T.rechazar, anular: T.anular };
const PREGUNTA: Record<AccionConfirmada, string> = {
  aprobar: T.confirmarAprobar,
  rechazar: T.confirmarRechazar,
  anular: T.confirmarAnular,
};
const CONFIRMA: Record<AccionConfirmada, string> = { aprobar: T.siAprobar, rechazar: T.siRechazar, anular: T.siAnular };

// Visto, Aprobar, Rechazar y Anular. Siempre está montado (aunque no quede ningún
// botón): así el error y el motivo escrito sobreviven a un cambio de estado.
export function AccionesAviso({
  id,
  tipo,
  remitenteNombre,
  posibles,
}: {
  id: number;
  tipo: TipoAviso;
  remitenteNombre: string;
  posibles: { confirmar: boolean; decidir: boolean; anular: boolean };
}) {
  const [modo, setModo] = useState<AccionConfirmada | null>(null);
  const [motivos, setMotivos] = useState({ rechazar: "", anular: "" });
  const { error, setError, ocupado, enviar } = useEnvio();
  const caja = useRef<HTMLFormElement>(null);
  const botones = useRef<Partial<Record<AccionConfirmada, HTMLButtonElement | null>>>({});
  const anterior = useRef<AccionConfirmada | null>(null);
  const textoMotivo = useRef<HTMLTextAreaElement>(null);
  const textoError = useRef<HTMLParagraphElement>(null);
  const motivoMal = campoConError(error) === "motivo";

  // Al salir bien (o si no queda el botón) el foco va al título del aviso.
  const alTitulo = () => document.getElementById("avd-titulo-aviso")?.focus();

  // El foco va a la confirmación al abrirla y vuelve a su botón al cerrarla.
  useEffect(() => {
    if (modo) caja.current?.focus();
    else if (anterior.current) {
      const boton = botones.current[anterior.current];
      if (boton) boton.focus();
      else alTitulo();
    }
    anterior.current = modo;
  }, [modo]);

  // Tras un error o un cambio de estado puede desaparecer el botón enfocado.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    if (error || anterior.current) (caja.current ?? textoError.current)?.focus();
  }, [error, posibles.confirmar, posibles.decidir, posibles.anular]);

  useEffect(() => {
    if (motivoMal) textoMotivo.current?.focus();
  }, [error, motivoMal]);

  const abrir = (m: AccionConfirmada | null) => {
    if (ocupado) return;
    setError(null);
    setModo(m);
  };
  const conMotivo = modo === "rechazar" || modo === "anular" ? modo : null;
  const sigueValiendo = modo !== null && accionDisponible(modo, posibles);

  const confirmar = (e: FormEvent) => {
    e.preventDefault();
    if (!modo || !sigueValiendo || ocupado) return;
    if (conMotivo && motivos[conMotivo].trim() === "") {
      textoMotivo.current?.focus(); // repetir el mismo error no vuelve a disparar el efecto
      return setError(E.motivo_obligatorio);
    }
    enviar(
      () =>
        modo === "anular"
          ? anularAviso(id, motivos.anular)
          : decidirAviso(id, modo === "aprobar" ? "aprobado" : "rechazado", modo === "rechazar" ? motivos.rechazar : undefined),
      () => {
        anterior.current = null;
        setModo(null);
        setMotivos({ rechazar: "", anular: "" });
        alTitulo();
      },
    );
  };

  const boton = (m: AccionConfirmada, clase: string) => (
    <button ref={(el) => void (botones.current[m] = el)} type="button" className={`${clase} aria-disabled:opacity-55`} aria-disabled={ocupado} onClick={() => abrir(m)}>
      {NOMBRE[m]}
    </button>
  );
  const hayBotones = posibles.confirmar || posibles.decidir || posibles.anular;
  if (!hayBotones && !modo && !error) return null;

  return (
    <section aria-label={T.acciones} className="space-y-3">
      {!modo && (posibles.confirmar || posibles.decidir) && (
        <div className={`avd-accion ${CLASE_TIPO[tipo]}`}>
          <p>
            <span className="block font-semibold text-oscuro">
              {posibles.decidir ? T.pideTuDecision : tipo === "alerta" ? T.pideTuVistoAlerta : T.pideTuVisto}
            </span>
            <span className="block text-sm">{posibles.decidir ? T.pideTuDecisionAyuda : T.pideTuVistoAyuda(remitenteNombre)}</span>
          </p>
          <div className="flex flex-wrap gap-3">
            {posibles.decidir && (
              <>
                {boton("aprobar", "boton min-h-11")}
                {boton("rechazar", "boton-sec min-h-11")}
              </>
            )}
            {posibles.confirmar && (
              <button type="button" className={`${posibles.decidir ? "boton-sec" : "boton"} min-h-11 aria-disabled:opacity-55`} aria-disabled={ocupado} onClick={() => enviar(() => confirmarVisto(id), alTitulo)}>
                {T.visto}
              </button>
            )}
          </div>
        </div>
      )}
      {!modo && posibles.anular && boton("anular", "boton-sec min-h-11")}

      {modo && (
        <form ref={caja} tabIndex={-1} onSubmit={confirmar} aria-label={NOMBRE[modo]} aria-describedby="avd-advertencia" className="aviso aviso-atencion space-y-3" noValidate>
          <p id="avd-advertencia">{sigueValiendo ? PREGUNTA[modo] : T.yaCambio}</p>
          {conMotivo && (
            <div>
              <label htmlFor="avd-motivo" className="mb-1.5 block text-sm font-semibold">
                {T.motivo}
              </label>
              <textarea
                id="avd-motivo"
                ref={textoMotivo}
                aria-invalid={motivoMal || undefined}
                aria-describedby={motivoMal ? "avd-error-accion" : undefined}
                rows={3}
                maxLength={LIMITES_AVISOS_DIRECTOS.motivoMax}
                className="campo"
                value={motivos[conMotivo]}
                readOnly={!sigueValiendo || ocupado}
                onChange={(e) => {
                  setMotivos({ ...motivos, [conMotivo]: e.target.value });
                  setError(errorTrasEditar(error, "motivo"));
                }}
                required
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {sigueValiendo && (
              <button type="submit" className="boton min-h-11 aria-disabled:opacity-55" aria-disabled={ocupado}>
                {ocupado ? T.enviando : CONFIRMA[modo]}
              </button>
            )}
            <button type="button" className="boton-sec min-h-11" disabled={ocupado} onClick={() => abrir(null)}>
              {sigueValiendo ? T.volverAtras : T.cerrar}
            </button>
          </div>
        </form>
      )}

      <div aria-live="polite">
        {error && (
          <p ref={textoError} tabIndex={-1} id="avd-error-accion" role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
