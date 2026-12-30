"use client";

import { useRef, useState } from "react";
import {
  importarLotePedidos,
  type ResumenLotePedidos,
} from "@/app/(portal)/coberturas/pedidos/importar/acciones";
import { leerHojasDelExcel } from "@/components/coberturas/leer-excel";
import {
  resumenInicialPedidos,
  sumarResumenPedidos,
} from "@/components/coberturas/pedidos/importar-pedidos-resumen";
import { ResultadoImportarPedidos } from "@/components/coberturas/pedidos/resultado-importar-pedidos";
import { VistaPreviaPedidos } from "@/components/coberturas/pedidos/vista-previa-pedidos";
import { partirEnLotes } from "@/lib/coberturas/importar/lotes";
import { armarImportacionPedidos } from "@/lib/coberturas/importar-pedidos/armar";
import { TEXTOS_IMPORTAR_PEDIDOS as T } from "@/lib/coberturas/importar-pedidos/textos";
import type { ResultadoImportacionPedidos } from "@/lib/coberturas/importar-pedidos/tipos";
import { hoyAR } from "@/lib/novedades/fechas";

const MAXIMO_ARCHIVO = 10 * 1024 * 1024;

type Etapa =
  | { tipo: "inicio" }
  | { tipo: "leyendo" }
  | { tipo: "previa"; resultado: ResultadoImportacionPedidos }
  | { tipo: "importando"; hecho: number; total: number }
  | { tipo: "listo"; resumen: ResumenLotePedidos; completo: boolean; error: string };

export function ImportadorPedidos() {
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "inicio" });
  const [errorArchivo, setErrorArchivo] = useState("");
  const [cargando, setCargando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function reiniciar() {
    setErrorArchivo("");
    setEtapa({ tipo: "inicio" });
    if (inputRef.current) inputRef.current.value = "";
  }

  async function elegirArchivo(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    if (!/\.xlsx$/i.test(archivo.name)) {
      e.target.value = "";
      return setErrorArchivo(T.errorFormato);
    }
    if (archivo.size > MAXIMO_ARCHIVO) {
      e.target.value = "";
      return setErrorArchivo(T.errorTamano);
    }

    setErrorArchivo("");
    setEtapa({ tipo: "leyendo" });
    try {
      const hojas = await leerHojasDelExcel(archivo, { raw: true });
      const resultado = armarImportacionPedidos(hojas, hoyAR());
      setEtapa({ tipo: "previa", resultado });
    } catch {
      e.target.value = "";
      setErrorArchivo(T.errorArchivo);
      setEtapa({ tipo: "inicio" });
    }
  }

  async function confirmar(resultado: ResultadoImportacionPedidos) {
    if (cargando) return;
    if (resultado.pedidos.length === 0) return setErrorArchivo(T.errorVacio);
    const lotes = partirEnLotes(resultado.pedidos);
    setErrorArchivo("");
    setCargando(true);
    setEtapa({ tipo: "importando", hecho: 0, total: lotes.length });

    let acc = resumenInicialPedidos();
    try {
      for (let i = 0; i < lotes.length; i++) {
        const res = await importarLotePedidos(lotes[i]);
        if ("error" in res) {
          setEtapa({ tipo: "listo", resumen: acc, completo: false, error: res.error });
          return;
        }
        acc = sumarResumenPedidos(acc, res.resumen);
        setEtapa({ tipo: "importando", hecho: i + 1, total: lotes.length });
      }
      setEtapa({ tipo: "listo", resumen: acc, completo: true, error: "" });
    } catch {
      setEtapa({ tipo: "listo", resumen: acc, completo: false, error: T.resultadoParcial });
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="space-y-6">
      <p className="aviso">{T.avisoPrivacidad}</p>
      {errorArchivo && <p role="alert" className="aviso aviso-error">{errorArchivo}</p>}

      {(etapa.tipo === "inicio" || etapa.tipo === "leyendo") && (
        <div className="panel space-y-3 p-5">
          <label htmlFor="archivo-pedidos" className="mb-1.5 block text-sm font-semibold">{T.archivo}</label>
          <input
            ref={inputRef}
            id="archivo-pedidos"
            type="file"
            accept=".xlsx"
            className="campo"
            disabled={etapa.tipo === "leyendo"}
            onChange={elegirArchivo}
          />
          {etapa.tipo === "leyendo" && <p role="status" className="text-sm font-medium text-tinta">{T.leyendo}</p>}
        </div>
      )}

      {etapa.tipo === "previa" && (
        <>
          <div className="flex flex-wrap gap-3">
            {etapa.resultado.pedidos.length > 0 && (
              <button type="button" className="boton" disabled={cargando} onClick={() => confirmar(etapa.resultado)}>
                {T.importar(etapa.resultado.pedidos.length)}
              </button>
            )}
            <button type="button" className="boton-sec" disabled={cargando} onClick={reiniciar}>{T.elegirOtro}</button>
          </div>
          <VistaPreviaPedidos resultado={etapa.resultado} />
        </>
      )}

      {etapa.tipo === "importando" && (
        <div role="status" className="panel space-y-3 p-5">
          <p className="text-sm font-semibold text-oscuro">{T.importando(etapa.hecho, etapa.total)}</p>
          <div className="h-2 overflow-hidden rounded-full bg-tinte-neutro">
            <div
              className="h-full bg-verde transition-[width] duration-150"
              style={{ width: `${etapa.total > 0 ? Math.round((etapa.hecho / etapa.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}

      {etapa.tipo === "listo" && (
        <ResultadoImportarPedidos resumen={etapa.resumen} completo={etapa.completo} error={etapa.error} onOtro={reiniciar} />
      )}
    </div>
  );
}
