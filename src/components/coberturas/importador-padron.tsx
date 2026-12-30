"use client";

import { useState, useTransition } from "react";
import { importarLote, type ResumenLote } from "@/app/(portal)/coberturas/importar/acciones";
import { armarImportacion } from "@/lib/coberturas/importar/armar";
import { CIERRE_FECHAS_EXCEL } from "@/lib/coberturas/importar/formulario";
import { partirEnLotes } from "@/lib/coberturas/importar/lotes";
import { TEXTOS_IMPORTAR as T } from "@/lib/coberturas/importar/textos";
import type { ResultadoImportacion } from "@/lib/coberturas/importar/tipos";
import { hoyAR } from "@/lib/novedades/fechas";
import { VistaPreviaImportacion } from "@/components/coberturas/vista-previa-importacion";
import { leerHojasDelExcel } from "@/components/coberturas/leer-excel";
import { PantallaResultado } from "@/components/coberturas/resultado-importacion";
import { RESUMEN_VACIO, sumar } from "@/components/coberturas/sumar-resumen";

const TAMANO_MAXIMO_BYTES = 10 * 1024 * 1024;

type Etapa =
  | { nombre: "inicio" }
  | { nombre: "leyendo" }
  | { nombre: "previa"; resultado: ResultadoImportacion }
  | { nombre: "importando"; hecho: number; total: number }
  | { nombre: "listo"; resumen: ResumenLote; completo: boolean };

// Elegir el Excel, ver la vista previa y mandar a la base por lotes. El archivo
// se lee acá, en el navegador, y no se sube a ningún lado.
export function ImportadorPadron() {
  const [etapa, setEtapa] = useState<Etapa>({ nombre: "inicio" });
  const [error, setError] = useState("");
  const [estaImportando, iniciar] = useTransition();

  const elegirArchivo = async (archivo: File | undefined) => {
    setError("");
    if (!archivo) return;
    if (!/\.xlsx$/i.test(archivo.name)) return setError(T.errorFormato);
    if (archivo.size > TAMANO_MAXIMO_BYTES) return setError(T.errorTamano);
    setEtapa({ nombre: "leyendo" });
    try {
      const resultado = armarImportacion(await leerHojasDelExcel(archivo), hoyAR());
      if (resultado.afiliados.length === 0) {
        setError(T.errorVacio);
        setEtapa({ nombre: "inicio" });
        return;
      }
      setEtapa({ nombre: "previa", resultado });
    } catch {
      setError(T.errorArchivo);
      setEtapa({ nombre: "inicio" });
    }
  };

  const importar = (resultado: ResultadoImportacion) => {
    const lotes = partirEnLotes(resultado.afiliados);
    iniciar(async () => {
      let acumulado = RESUMEN_VACIO;
      for (const [i, lote] of lotes.entries()) {
        setEtapa({ nombre: "importando", hecho: i + 1, total: lotes.length });
        const respuesta = await importarLote(lote);
        if ("error" in respuesta) {
          // Lo ya cargado queda: reimportar el mismo archivo completa el resto.
          setError(respuesta.error);
          setEtapa({ nombre: "listo", resumen: acumulado, completo: false });
          return;
        }
        acumulado = sumar(acumulado, respuesta.resumen);
      }
      setEtapa({ nombre: "listo", resumen: acumulado, completo: true });
    });
  };

  const volver = () => {
    setError("");
    setEtapa({ nombre: "inicio" });
  };

  return (
    <div className="space-y-5">
      <p className="aviso">{T.avisoPrivacidad}</p>
      <div aria-live="polite" role="status">
        {etapa.nombre === "leyendo" && <p>{T.leyendo}</p>}
        {etapa.nombre === "importando" && <p className="font-semibold">{T.importando(etapa.hecho, etapa.total)}</p>}
      </div>
      {error && etapa.nombre !== "listo" && (
        <p role="alert" className="aviso aviso-error">
          {error}
        </p>
      )}

      {etapa.nombre === "inicio" && (
        <div>
          <label htmlFor="cob-importar-archivo" className="mb-1.5 block text-sm font-semibold">
            {T.archivo}
          </label>
          <input
            id="cob-importar-archivo"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="campo max-w-md"
            onChange={(e) => {
              void elegirArchivo(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {etapa.nombre === "previa" && (
        <>
          {hoyAR() >= CIERRE_FECHAS_EXCEL && <p className="aviso aviso-atencion">{T.fechasCerradas}</p>}
          <VistaPreviaImportacion resultado={etapa.resultado} />
          <div className="flex flex-wrap gap-3">
            <button type="button" className="boton" disabled={estaImportando} onClick={() => importar(etapa.resultado)}>
              {T.importar(etapa.resultado.afiliados.length)}
            </button>
            <button type="button" className="boton-sec" onClick={volver}>
              {T.elegirOtro}
            </button>
          </div>
        </>
      )}

      {etapa.nombre === "listo" && <PantallaResultado resumen={etapa.resumen} completo={etapa.completo} error={error} onOtro={volver} />}
    </div>
  );
}
