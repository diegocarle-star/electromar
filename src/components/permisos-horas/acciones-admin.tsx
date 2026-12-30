"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { cancelarPermiso, pedirComprobante, resolverPermiso } from "@/app/(portal)/admin/inasistencias/permiso/acciones";
import { TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { LIMITES_INASISTENCIAS } from "@/lib/inasistencias/validar";
import type { AccionAdminPermiso } from "@/lib/permisos-horas/formato";
import { ERRORES_PERMISOS, NOMBRE_ESTADO_PERMISO, TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";
import type { EstadoPermiso } from "@/lib/permisos-horas/tipos";

const ETIQUETA: Record<AccionAdminPermiso, string> = {
  aprobar: T.aprobar,
  rechazar: T.rechazar,
  cambiar: T.cambiarDecision,
  pedir: T.pedirComprobante,
  cancelar: T.cancelar,
};
const CLASE: Record<AccionAdminPermiso, string> = {
  aprobar: "boton min-h-11",
  rechazar: "boton-sec min-h-11",
  cambiar: "boton-sec min-h-11",
  pedir: "boton-sec min-h-11",
  cancelar: "boton-sec min-h-11 text-error",
};

// Lo que el administrador puede hacer con un permiso: qué botones hay lo decide
// accionesDelAdmin. Mismo manejo del foco que las acciones de inasistencias.
export function AccionesAdminPermiso({
  id,
  estado,
  esPropio,
  acciones,
}: {
  id: number;
  estado: EstadoPermiso;
  esPropio: boolean;
  acciones: readonly AccionAdminPermiso[];
}) {
  const [modo, setModo] = useState<AccionAdminPermiso | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);
  const [guardando, iniciar] = useTransition();
  const caja = useRef<HTMLFormElement>(null);
  const resultado = useRef<HTMLParagraphElement>(null);
  const botones = useRef<Partial<Record<AccionAdminPermiso, HTMLButtonElement | null>>>({});
  const modoAnterior = useRef<AccionAdminPermiso | null>(null);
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

  if (estado === "cancelado" && !hecho) return null;

  const abrir = (m: AccionAdminPermiso) => {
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
  const nuevoEstado: "aprobado" | "rechazado" =
    modo === "aprobar" ? "aprobado" : modo === "rechazar" ? "rechazado" : estado === "aprobado" ? "rechazado" : "aprobado";
  const motivoObligatorio = modo === "rechazar" || modo === "cambiar" || (modo === "cancelar" && !esPropio);
  const pideMotivo = modo !== null && modo !== "pedir";
  const pregunta =
    modo === "aprobar"
      ? T.confirmarAprobar
      : modo === "pedir"
        ? T.confirmarPedir
        : modo === "cambiar"
          ? T.confirmarCambio(NOMBRE_ESTADO_PERMISO[nuevoEstado])
          : null;

  const confirmar = (e: FormEvent) => {
    e.preventDefault();
    if (!modo) return;
    if (motivoObligatorio && motivo.trim() === "") return setError(ERRORES_PERMISOS.motivo_obligatorio);
    iniciar(async () => {
      setError(null);
      try {
        const r =
          modo === "pedir"
            ? await pedirComprobante(id)
            : modo === "cancelar"
              ? await cancelarPermiso(id, motivo)
              : await resolverPermiso(id, nuevoEstado, motivo, modo === "cambiar");
        if (r?.error) return setError(r.error);
        setModo(null);
        setHecho(true);
      } catch (e) {
        // Un redirect de la acción llega como excepción: ese lo maneja Next.
        unstable_rethrow(e);
        setError(TI.errorEnvio);
      }
    });
  };

  return (
    <section aria-label={TI.ariaAcciones} className="panel space-y-4">
      {esPropio && (
        <p role="status" className="aviso aviso-atencion">
          {T.propioResolver}
        </p>
      )}

      {hecho && modo === null && (
        <p ref={resultado} tabIndex={-1} role="status" className="aviso aviso-ok">
          {TI.resultadoOk}
        </p>
      )}

      {modo === null ? (
        <div className="flex flex-wrap gap-3">
          {acciones.map((a) => (
            <button key={a} ref={(el) => void (botones.current[a] = el)} type="button" className={CLASE[a]} onClick={() => abrir(a)}>
              {ETIQUETA[a]}
            </button>
          ))}
        </div>
      ) : (
        <form ref={caja} tabIndex={-1} onSubmit={confirmar} className="aviso aviso-atencion space-y-3" noValidate aria-label={ETIQUETA[modo]}>
          {pregunta && <p>{pregunta}</p>}
          {pideMotivo && (
            <div>
              <label htmlFor="perm-adm-motivo" className="mb-1.5 block text-sm font-semibold">
                {motivoObligatorio ? TI.motivoObligatorio : TI.motivoOpcional}
              </label>
              <textarea
                id="perm-adm-motivo"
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
              {guardando ? TI.guardando : TI.confirmar}
            </button>
            <button type="button" className="boton-sec min-h-11" disabled={guardando} onClick={volver}>
              {TI.noCancelar}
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
