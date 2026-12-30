"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { leerCotizacionConIa } from "@/app/(portal)/coberturas/ia/acciones";
import { Campo } from "@/components/coberturas/campo-formulario";
import {
  claveArchivoElegido,
  elegirArchivosPedido,
  prepararArchivosParaIa,
  type ArchivoPedidoElegido,
} from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import type { AdjuntoPedidoDetalle } from "@/lib/coberturas-pedidos";
import { tamanoLegible } from "@/lib/coberturas/adjuntos";
import { NOMBRE_ESTADO_COTIZACION, NOMBRE_TIPO_OFERTA } from "@/lib/coberturas/estados";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import {
  MAX_ARCHIVOS_IA,
  type CotizacionExtraidaIa,
  type ResultadoCotizacionIa,
} from "@/lib/coberturas/ia/tipos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";

export function AsistenteCotizacionIa({
  pedidoId,
  adjuntos,
  alAplicarOferta,
  alCerrar,
}: {
  pedidoId: number;
  adjuntos: AdjuntoPedidoDetalle[];
  alAplicarOferta: (oferta: CotizacionExtraidaIa) => void;
  alCerrar: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [textoMail, setTextoMail] = useState("");
  const [adjuntoIds, setAdjuntoIds] = useState<string[]>([]);
  const [elegidos, setElegidos] = useState<ArchivoPedidoElegido[]>([]);
  const [resultado, setResultado] = useState<ResultadoCotizacionIa | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, iniciar] = useTransition();

  const totalSeleccionados = adjuntoIds.length + elegidos.length;

  const alternarAdjunto = (id: string) => {
    setError(null);
    setAdjuntoIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length + elegidos.length >= MAX_ARCHIVOS_IA) {
        setError(`Podés combinar hasta ${MAX_ARCHIVOS_IA} archivos por lectura con IA.`);
        return prev;
      }
      return [...prev, id];
    });
  };

  const alElegirArchivos = async (e: ChangeEvent<HTMLInputElement>) => {
    const lista = e.target.files;
    if (!lista || lista.length === 0) return;
    const cupoLocal = Math.max(0, MAX_ARCHIVOS_IA - adjuntoIds.length);
    const r = await elegirArchivosPedido(lista, cupoLocal, elegidos);
    e.target.value = "";

    const avisos: string[] = [...r.errores];
    if (r.omitidosPorCupo > 0) {
      avisos.push(`Se omitieron ${r.omitidosPorCupo} archivo(s): el máximo por lectura es ${MAX_ARCHIVOS_IA}.`);
    }
    if (r.validos.length > 0) {
      setElegidos((prev) => [...prev, ...r.validos]);
    }
    setError(avisos.length > 0 ? avisos.join(" ") : null);
  };

  const quitarLocal = (clave: string) => {
    setElegidos((prev) => prev.filter((item) => claveArchivoElegido(item.archivo) !== clave));
    setError(null);
  };

  const analizar = () => {
    setError(null);
    setResultado(null);
    const locales = [...elegidos];
    const guardados = [...adjuntoIds];

    iniciar(async () => {
      const fd = new FormData();
      fd.set("pedidoId", String(pedidoId));
      if (textoMail.trim()) fd.set("textoMail", textoMail.trim());
      for (const id of guardados) {
        fd.append("adjuntoIds", id);
      }
      if (locales.length > 0) {
        const preparados = await prepararArchivosParaIa(locales);
        if (!preparados.ok) {
          setError(preparados.error);
          return;
        }
        for (const archivo of preparados.archivos) {
          fd.append("archivos", archivo);
        }
      }

      const r = await leerCotizacionConIa(fd);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setResultado(r.datos);
    });
  };

  return (
    <div className="space-y-4 rounded-[var(--radius-medio)] border border-linea bg-superficie-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold text-oscuro">{TEXTOS_IA.leerCotizacionBtn}</h4>
        <button type="button" className="boton-sec chico" onClick={alCerrar} disabled={procesando}>
          Cerrar asistente
        </button>
      </div>

      <Campo id="ia-cot-mail" etiqueta="Texto del mail o presupuesto (opcional si adjuntás archivos)">
        <textarea
          id="ia-cot-mail"
          rows={3}
          className="campo"
          maxLength={25000}
          value={textoMail}
          onChange={(e) => {
            setTextoMail(e.target.value);
            setError(null);
          }}
        />
      </Campo>

      <div className="grid gap-4 sm:grid-cols-2">
        {adjuntos.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">
              Adjuntos ya subidos al pedido (tildá hasta {MAX_ARCHIVOS_IA})
            </legend>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-[var(--radius-chico)] border border-linea bg-superficie p-2.5 text-xs">
              {adjuntos.map((a) => {
                const marcado = adjuntoIds.includes(a.id);
                return (
                  <label key={a.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-oscuro"
                      disabled={procesando || (!marcado && totalSeleccionados >= MAX_ARCHIVOS_IA)}
                      checked={marcado}
                      onChange={() => alternarAdjunto(a.id)}
                    />
                    <span className="[overflow-wrap:anywhere]">{a.nombre}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="space-y-2">
          <label htmlFor="ia-cot-archivo" className="block text-sm font-semibold">
            O subí una o varias fotos / PDF para leer (máx. {MAX_ARCHIVOS_IA} en total)
          </label>
          <input
            ref={inputRef}
            id="ia-cot-archivo"
            type="file"
            multiple
            disabled={procesando || totalSeleccionados >= MAX_ARCHIVOS_IA}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="max-w-full text-sm file:mr-3 file:rounded-[var(--radius-chico)] file:border file:border-linea file:bg-superficie file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-oscuro"
            onChange={alElegirArchivos}
          />
          {elegidos.length > 0 && (
            <ul className="space-y-1 rounded-[var(--radius-chico)] border border-linea bg-superficie p-2 text-xs">
              {elegidos.map((item) => {
                const clave = claveArchivoElegido(item.archivo);
                return (
                  <li key={clave} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="[overflow-wrap:anywhere]">
                      {item.nombre} <span className="text-gris">({tamanoLegible(item.archivo.size)})</span>
                    </span>
                    <button
                      type="button"
                      disabled={procesando}
                      onClick={() => quitarLocal(clave)}
                      className="font-semibold text-bordo underline-offset-4 hover:underline"
                    >
                      Quitar
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="boton-sec"
          disabled={procesando || (!textoMail.trim() && totalSeleccionados === 0)}
          onClick={analizar}
        >
          {procesando ? TEXTOS_IA.procesando : "Extraer ofertas"}
        </button>
      </div>

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      {resultado && (
        <div className="space-y-3 border-t border-linea-suave pt-3">
          {resultado.avisos.map((av, idx) => (
            <p key={idx} className="aviso aviso-atencion text-sm">
              {av}
            </p>
          ))}
          {resultado.cotizaciones.map((c, idx) => (
            <div key={idx} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-chico)] border border-linea bg-superficie p-3 text-sm">
              <div className="space-y-0.5">
                <p className="font-semibold text-oscuro">
                  {c.drogueriaNombre ?? c.drogueriaTexto ?? "Droguería sin identificar"}
                  {!c.drogueriaId && c.drogueriaTexto ? " (elegir en catálogo)" : ""}
                </p>
                <p className="text-xs text-gris">
                  {NOMBRE_ESTADO_COTIZACION[c.estado]} · {NOMBRE_TIPO_OFERTA[c.tipoOferta]} · {formatoMoneda(c.importe)}
                  {c.desglose.length > 0 ? ` · ${c.desglose.length} ítem(s) desglosados` : ""}
                </p>
              </div>
              <button type="button" className="boton-sec chico" onClick={() => alAplicarOferta(c)}>
                Cargar en el formulario
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
