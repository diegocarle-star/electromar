"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { cancelarInasistencia, pedirCertificado, resolverInasistencia } from "@/app/(portal)/admin/inasistencias/acciones";
import { ERRORES_INASISTENCIAS, NOMBRE_ESTADO, TEXTOS_INASISTENCIAS as T } from "@/lib/inasistencias/textos";
import type { EstadoInasistencia } from "@/lib/inasistencias/tipos";
import { LIMITES_INASISTENCIAS } from "@/lib/inasistencias/validar";

type Modo = "justificar" | "no_justificar" | "pedir" | "cancelar" | "cambiar";

// Lo que el administrador puede hacer con un aviso. En el propio no hay botones
// de resolver (la base también lo impide): solo cancelar si está avisada.
export function AccionesAdminInasistencia({
  id,
  estado,
  esPropia,
  puedePedir,
}: {
  id: number;
  estado: EstadoInasistencia;
  esPropia: boolean;
  puedePedir: boolean;
}) {
  const [modo, setModo] = useState<Modo | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);
  const [guardando, iniciar] = useTransition();
  const caja = useRef<HTMLFormElement>(null);
  const resultado = useRef<HTMLParagraphElement>(null);
  // Los botones que abren cada confirmación: al volver, el foco regresa al mismo.
  const botones = useRef<Partial<Record<Modo, HTMLButtonElement | null>>>({});
  const modoAnterior = useRef<Modo | null>(null);
  const volvio = useRef(false);

  useEffect(() => {
    const anterior = modoAnterior.current;
    modoAnterior.current = modo;
    if (modo) caja.current?.focus();
    else if (anterior && volvio.current) botones.current[anterior]?.focus();
    volvio.current = false;
  }, [modo]);

  useEffect(() => {
    if (hecho) resultado.current?.focus();
  }, [hecho]);

  if (estado === "cancelada" && !hecho) return null;

  const resuelta = estado === "justificada" || estado === "no_justificada";
  const puedeCancelar = !esPropia || estado === "avisada";
  const abrir = (m: Modo) => {
    setError(null);
    setMotivo("");
    setHecho(false);
    setModo(m);
  };
  const volver = () => {
    volvio.current = true;
    setModo(null);
    setError(null);
  };

  // En un cambio de decisión se pasa al estado contrario al actual.
  const nuevoEstado: "justificada" | "no_justificada" =
    modo === "justificar" ? "justificada" : modo === "no_justificar" ? "no_justificada" : estado === "justificada" ? "no_justificada" : "justificada";
  const motivoObligatorio = modo === "no_justificar" || modo === "cambiar" || (modo === "cancelar" && !esPropia);

  const confirmar = (e: FormEvent) => {
    e.preventDefault();
    if (!modo) return;
    if (motivoObligatorio && motivo.trim() === "") return setError(ERRORES_INASISTENCIAS.motivo_obligatorio);
    iniciar(async () => {
      setError(null);
      const r =
        modo === "pedir"
          ? await pedirCertificado(id)
          : modo === "cancelar"
            ? await cancelarInasistencia(id, motivo)
            : await resolverInasistencia(id, nuevoEstado, motivo, modo === "cambiar");
      if (r?.error) return setError(r.error);
      setModo(null);
      setHecho(true);
    });
  };

  const pregunta =
    modo === "justificar"
      ? T.confirmarJustificar
      : modo === "pedir"
        ? T.confirmarPedir
        : modo === "cambiar"
          ? T.confirmarCambio(NOMBRE_ESTADO[nuevoEstado])
          : null;
  const pideMotivo = modo !== null && modo !== "pedir" && modo !== "justificar";
  const etiquetaBoton: Record<Modo, string> = {
    justificar: T.justificar,
    no_justificar: T.noJustificar,
    pedir: T.pedirCertificado,
    cancelar: T.cancelarAdmin,
    cambiar: T.cambiarDecision,
  };
  const boton = (m: Modo, clase: string) => (
    <button ref={(el) => void (botones.current[m] = el)} type="button" className={clase} onClick={() => abrir(m)}>
      {etiquetaBoton[m]}
    </button>
  );

  return (
    <section aria-label={T.ariaAcciones} className="panel space-y-4">
      {esPropia && (
        <p role="status" className="aviso aviso-atencion">
          {T.propiaResolver}
        </p>
      )}

      {hecho && modo === null && (
        <p ref={resultado} tabIndex={-1} role="status" className="aviso aviso-ok">
          {T.resultadoOk}
        </p>
      )}

      {modo === null ? (
        <div className="flex flex-wrap gap-3">
          {!esPropia && estado === "avisada" && (
            <>
              {boton("justificar", "boton min-h-11")}
              {boton("no_justificar", "boton-sec min-h-11")}
            </>
          )}
          {!esPropia && resuelta && boton("cambiar", "boton-sec min-h-11")}
          {!esPropia && puedePedir && boton("pedir", "boton-sec min-h-11")}
          {puedeCancelar && estado !== "cancelada" && boton("cancelar", "boton-sec min-h-11 text-error")}
        </div>
      ) : (
        <form ref={caja} tabIndex={-1} onSubmit={confirmar} className="aviso aviso-atencion space-y-3" noValidate aria-label={etiquetaBoton[modo]}>
          {pregunta && <p>{pregunta}</p>}
          {pideMotivo && (
            <div>
              <label htmlFor="ina-adm-motivo" className="mb-1.5 block text-sm font-semibold">
                {motivoObligatorio ? T.motivoObligatorio : T.motivoOpcional}
              </label>
              <textarea
                id="ina-adm-motivo"
                rows={3}
                maxLength={LIMITES_INASISTENCIAS.motivoMax}
                className="campo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="boton min-h-11" disabled={guardando}>
              {guardando ? T.guardando : T.confirmar}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={volver}>
              {T.noCancelar}
            </button>
          </div>
        </form>
      )}

      <div aria-live="polite">
        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
