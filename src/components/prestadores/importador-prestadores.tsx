"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/marco/icono";
import { leerHojasDelExcel } from "@/components/coberturas/leer-excel";
import { importarPrestadores } from "@/app/(portal)/herramientas/prestadores/acciones";
import { parsearExcelPrestadores } from "@/lib/prestadores/parsear";
import { TEXTOS } from "@/lib/prestadores/textos";
import type { ResultadoParseo } from "@/lib/prestadores/tipos";

const TAMANO_MAXIMO_BYTES = 10 * 1024 * 1024;
const T = TEXTOS.importar;

type Etapa =
  | { estado: "inicio" }
  | { estado: "leyendo" }
  | { estado: "previa"; archivoNombre: string; resultado: ResultadoParseo }
  | { estado: "listo"; cantidad: number };

type Props = {
  abierto: boolean;
  cantidadConservados: number;
  onCerrar: () => void;
};

export function ImportadorPrestadores({ abierto, cantidadConservados, onCerrar }: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>({ estado: "inicio" });
  const [error, setError] = useState("");
  const [guardando, iniciar] = useTransition();

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (abierto) {
      if (!d.open) d.showModal();
    } else if (d.open) {
      d.close();
    }
  }, [abierto]);

  const reiniciar = () => {
    setError("");
    setEtapa({ estado: "inicio" });
  };

  const elegirArchivo = async (archivo: File | undefined) => {
    setError("");
    if (!archivo) return;
    if (!/\.xlsx$/i.test(archivo.name)) {
      setError(T.errorFormato);
      return;
    }
    if (archivo.size > TAMANO_MAXIMO_BYTES) {
      setError(T.errorTamano);
      return;
    }
    setEtapa({ estado: "leyendo" });
    try {
      const hojas = await leerHojasDelExcel(archivo);
      const resultado = parsearExcelPrestadores(hojas);
      if (resultado.filas.length === 0) {
        setError(T.errorVacio);
        setEtapa({ estado: "inicio" });
        return;
      }
      setEtapa({ estado: "previa", archivoNombre: archivo.name, resultado });
    } catch {
      setError(T.errorLectura);
      setEtapa({ estado: "inicio" });
    }
  };

  const confirmar = (archivoNombre: string, resultado: ResultadoParseo) => {
    setError("");
    iniciar(async () => {
      const resp = await importarPrestadores(archivoNombre, resultado.filas);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      setEtapa({ estado: "listo", cantidad: resp.cantidad });
      router.refresh();
    });
  };

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="importar-prestadores-titulo"
      onClose={() => {
        reiniciar();
        onCerrar();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !guardando) dialogoRef.current?.close();
      }}
    >
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-linea-suave pb-4">
          <div>
            <h3 id="importar-prestadores-titulo" className="text-lg font-semibold text-oscuro">
              {T.titulo}
            </h3>
            <p className="mt-1 text-sm text-gris">{T.bajada}</p>
          </div>
          <button
            type="button"
            className="marco-icono-btn shrink-0"
            aria-label={TEXTOS.cerrar}
            disabled={guardando}
            onClick={() => dialogoRef.current?.close()}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>

        <div aria-live="polite" role="status">
          {etapa.estado === "leyendo" && <p className="text-sm font-medium text-oscuro">{T.leyendo}</p>}
          {guardando && <p className="text-sm font-semibold text-bordo">{T.guardando}</p>}
        </div>

        {error && (
          <p role="alert" className="aviso aviso-error">
            {error}
          </p>
        )}

        {cantidadConservados > 0 && etapa.estado !== "listo" && (
          <p className="aviso">{T.notaManuales(cantidadConservados)}</p>
        )}

        {etapa.estado !== "listo" && (
          <p className="text-xs text-gris">{T.notaSoloPrestadores}</p>
        )}

        {etapa.estado === "inicio" && (
          <div>
            <label htmlFor="prestadores-excel-input" className="mb-1.5 block text-sm font-semibold text-oscuro">
              {T.archivoLabel}
            </label>
            <input
              id="prestadores-excel-input"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="campo"
              onChange={(e) => {
                void elegirArchivo(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
        )}

        {etapa.estado === "previa" && (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-4">
              <p className="text-sm font-semibold text-oscuro">{etapa.archivoNombre}</p>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs font-semibold text-gris">Total a cargar (hoja PRESTADORES)</dt>
                  <dd className="text-2xl font-bold text-bordo">{etapa.resultado.resumen.total}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-gris">No publican en cartilla</dt>
                  <dd className="text-2xl font-bold text-oscuro">
                    {etapa.resultado.filas.filter((f) => !f.publicaEnCartilla).length}
                  </dd>
                </div>
              </dl>
            </div>

            {etapa.resultado.resumen.avisos.length > 0 && (
              <div className="aviso aviso-atencion space-y-1">
                <p className="font-semibold text-bordo">Avisos de lectura:</p>
                <ul className="list-disc pl-5 text-sm">
                  {etapa.resultado.resumen.avisos.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className="boton"
                disabled={guardando}
                onClick={() => confirmar(etapa.archivoNombre, etapa.resultado)}
              >
                {T.confirmar(etapa.resultado.resumen.total)}
              </button>
              <button type="button" className="boton-sec" disabled={guardando} onClick={reiniciar}>
                {T.elegirOtro}
              </button>
            </div>
          </div>
        )}

        {etapa.estado === "listo" && (
          <div className="space-y-4">
            <p className="aviso aviso-ok font-medium text-ok">{T.exito(etapa.cantidad)}</p>
            <div className="flex justify-end">
              <button type="button" className="boton" onClick={() => dialogoRef.current?.close()}>
                {TEXTOS.cerrar}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
