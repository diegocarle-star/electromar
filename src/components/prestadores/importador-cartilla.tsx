"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icono } from "@/components/marco/icono";
import { leerHojasDelExcel } from "@/components/coberturas/leer-excel";
import { importarCartilla } from "@/app/(portal)/herramientas/prestadores/acciones";
import { completarCuitsCartilla } from "@/lib/prestadores/cartilla-cuit";
import { parsearExcelCartilla } from "@/lib/prestadores/cartilla-parsear";
import { TEXTOS } from "@/lib/prestadores/textos";
import type {
  Prestador,
  ResumenCruceCuit,
  ResumenParseoCartilla,
  SedeCartillaBase,
} from "@/lib/prestadores/tipos";

const TAMANO_MAXIMO_BYTES = 15 * 1024 * 1024;
const T = TEXTOS.cartilla.importar;

type VistaPrevia = {
  archivoNombre: string;
  sedes: SedeCartillaBase[];
  parseo: ResumenParseoCartilla;
  cruce: ResumenCruceCuit;
};

type Etapa =
  | { estado: "inicio" }
  | { estado: "leyendo" }
  | { estado: "previa"; data: VistaPrevia }
  | { estado: "listo"; medicas: number; farmacias: number };

type Props = {
  abierto: boolean;
  prestadores: Prestador[];
  cantidadConservados: number;
  onCerrar: () => void;
};

export function ImportadorCartilla({
  abierto,
  prestadores,
  cantidadConservados,
  onCerrar,
}: Props) {
  const dialogoRef = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>({ estado: "inicio" });
  const [error, setError] = useState("");
  const [guardando, iniciar] = useTransition();

  useEffect(() => {
    const d = dialogoRef.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);

  const reiniciar = () => {
    setError("");
    setEtapa({ estado: "inicio" });
  };

  const elegirArchivo = async (archivo: File | undefined) => {
    setError("");
    if (!archivo) return;
    if (!/\.xlsx$/i.test(archivo.name)) {
      setError(TEXTOS.importar.errorFormato);
      return;
    }
    if (archivo.size > TAMANO_MAXIMO_BYTES) {
      setError("El archivo supera el límite de 15 MB.");
      return;
    }
    setEtapa({ estado: "leyendo" });
    try {
      const hojas = await leerHojasDelExcel(archivo);
      const parsed = parsearExcelCartilla(hojas);
      const combinadas = [...parsed.sedesMedicas, ...parsed.farmacias];
      if (combinadas.length === 0) {
        setError(T.errorVacio);
        setEtapa({ estado: "inicio" });
        return;
      }
      const cruce = completarCuitsCartilla(combinadas, prestadores);
      setEtapa({
        estado: "previa",
        data: {
          archivoNombre: archivo.name,
          sedes: cruce.sedes,
          parseo: parsed.resumen,
          cruce: cruce.resumen,
        },
      });
    } catch {
      setError(TEXTOS.importar.errorLectura);
      setEtapa({ estado: "inicio" });
    }
  };

  const confirmar = (data: VistaPrevia) => {
    setError("");
    iniciar(async () => {
      const resp = await importarCartilla(data.archivoNombre, data.sedes);
      if (!resp.ok) {
        setError(resp.error);
        return;
      }
      setEtapa({
        estado: "listo",
        medicas: resp.cantidadMedica,
        farmacias: resp.cantidadFarmacias,
      });
      router.refresh();
    });
  };

  return (
    <dialog
      ref={dialogoRef}
      className="prestador-dialogo"
      aria-labelledby="importar-cartilla-titulo"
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
            <h3 id="importar-cartilla-titulo" className="text-lg font-semibold text-oscuro">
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

        {etapa.estado === "inicio" && (
          <div>
            <label htmlFor="cartilla-excel-input" className="mb-1.5 block text-sm font-semibold text-oscuro">
              {T.archivoLabel}
            </label>
            <input
              id="cartilla-excel-input"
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
              <p className="text-sm font-semibold text-oscuro">{etapa.data.archivoNombre}</p>
              <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <dt className="text-xs font-semibold text-gris">Sedes médicas</dt>
                  <dd className="text-2xl font-bold text-bordo">{etapa.data.parseo.sedesMedicas}</dd>
                  <dd className="text-xs text-gris">de {etapa.data.parseo.filasMedicasOriginales} filas</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-gris">Farmacias</dt>
                  <dd className="text-2xl font-bold text-oscuro">{etapa.data.parseo.farmacias}</dd>
                  <dd className="text-xs text-gris">de {etapa.data.parseo.filasFarmaciasOriginales} filas</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-gris">Total a importar</dt>
                  <dd className="text-2xl font-bold text-oscuro">{etapa.data.cruce.total}</dd>
                </div>
              </dl>

              <div className="mt-4 border-t border-linea-suave pt-3">
                <p className="text-xs font-semibold text-gris">Cruce automático de CUITs contra Relevamiento</p>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-gris">Del archivo</dt>
                    <dd className="font-semibold text-oscuro">{etapa.data.cruce.archivo}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gris">Match individual</dt>
                    <dd className="font-semibold text-verde-texto">{etapa.data.cruce.individual}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gris">Heredado de red</dt>
                    <dd className="font-semibold text-bordo">{etapa.data.cruce.red}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gris">Sin CUIT</dt>
                    <dd className="font-semibold text-gris">{etapa.data.cruce.sinCuit}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {etapa.data.cruce.sinCuitLista.length > 0 && (
              <details className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie px-4 py-2.5">
                <summary className="cursor-pointer text-xs font-semibold text-bordo">
                  Ver registros que quedaron sin CUIT ({etapa.data.cruce.sinCuitLista.length})
                </summary>
                <ul className="mt-2 max-h-[180px] space-y-1 overflow-y-auto text-xs text-tinta">
                  {etapa.data.cruce.sinCuitLista.slice(0, 100).map((item, i) => (
                    <li key={i}>
                      <span className="font-medium">{item.razonSocial}</span>
                      {item.localidad ? ` · ${item.localidad}` : ""}
                      {item.red ? ` · Red: ${item.red}` : ""}
                    </li>
                  ))}
                  {etapa.data.cruce.sinCuitLista.length > 100 && (
                    <li className="text-gris">
                      … y {etapa.data.cruce.sinCuitLista.length - 100} más (se pueden completar editando cada ficha).
                    </li>
                  )}
                </ul>
              </details>
            )}

            {etapa.data.parseo.avisos.length > 0 && (
              <div className="aviso aviso-atencion space-y-1">
                <p className="font-semibold text-bordo">Avisos de lectura:</p>
                <ul className="list-disc pl-5 text-sm">
                  {etapa.data.parseo.avisos.map((a, i) => (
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
                onClick={() => confirmar(etapa.data)}
              >
                {T.confirmar(etapa.data.parseo.sedesMedicas, etapa.data.parseo.farmacias)}
              </button>
              <button type="button" className="boton-sec" disabled={guardando} onClick={reiniciar}>
                {TEXTOS.importar.elegirOtro}
              </button>
            </div>
          </div>
        )}

        {etapa.estado === "listo" && (
          <div className="space-y-4">
            <p className="aviso aviso-ok font-medium text-ok">
              {T.exito(etapa.medicas, etapa.farmacias)}
            </p>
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
