"use client";

import { useMemo, useState } from "react";
import { FiltrosPadronPanel } from "@/components/coberturas/filtros-padron";
import { BotonExcel } from "@/components/coberturas/boton-excel";
import { TablaPadron } from "@/components/coberturas/tabla-padron";
import {
  contarEnteSinCompletar,
  contarPorEstado,
  filasParaExcel,
  filtrarPadron,
  FILTROS_VACIOS,
  nombreArchivoExcel,
  type FilaPadron,
  type FiltrosPadron,
} from "@/lib/coberturas/padron";
import { ESTADOS_CRONICIDAD, TEXTOS } from "@/lib/coberturas/textos";

// Padrón con buscador y filtros. La búsqueda vive en el navegador (nunca en la
// URL): así el DNI o el nombre buscado no queda en el historial ni en los logs.
export function VistaPadron({ filas, hoy }: { filas: FilaPadron[]; hoy: string }) {
  const [filtros, setFiltros] = useState<FiltrosPadron>(FILTROS_VACIOS);
  const cambiar = (cambio: Partial<FiltrosPadron>) => setFiltros((f) => ({ ...f, ...cambio }));

  const visibles = useMemo(() => filtrarPadron(filas, filtros), [filas, filtros]);
  // Los contadores de cada estado respetan los demás filtros, no el de estado.
  const conteo = useMemo(() => contarPorEstado(filtrarPadron(filas, { ...filtros, estado: "" })), [filas, filtros]);
  const totalConEstados = ESTADOS_CRONICIDAD.reduce((suma, e) => suma + conteo[e], 0);

  return (
    <div className="space-y-5">
      <FiltrosPadronPanel
        filtros={filtros}
        conteo={conteo}
        totalConEstados={totalConEstados}
        sinEnte={contarEnteSinCompletar(filas, filtros.verInactivos)}
        alCambiar={cambiar}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-gris">
          {TEXTOS.mostrando(visibles.length, filas.length)}
        </p>
        <BotonExcel filas={filasParaExcel(visibles)} hoja="Padrón" archivo={nombreArchivoExcel("padron", hoy)} />
      </div>

      {visibles.length === 0 ? (
        <p className="aviso">{filas.length === 0 ? TEXTOS.padronVacio : TEXTOS.sinResultados}</p>
      ) : (
        <TablaPadron filas={visibles} titulo={TEXTOS.padron} />
      )}
    </div>
  );
}
