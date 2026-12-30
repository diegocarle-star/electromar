"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { leerRecetaConIa } from "@/app/(portal)/coberturas/ia/acciones";
import {
  claveArchivoElegido,
  elegirArchivosPedido,
  prepararArchivosParaIa,
  type ArchivoPedidoElegido,
} from "@/components/coberturas/pedidos/subir-adjunto-pedido";
import { tamanoLegible } from "@/lib/coberturas/adjuntos";
import { fechaCorta } from "@/lib/coberturas/formato";
import { TEXTOS_IA } from "@/lib/coberturas/ia/textos";
import { MAX_ARCHIVOS_IA, type ResultadoRecetaIa } from "@/lib/coberturas/ia/tipos";

export function AsistenteRecetaIa({
  iaHabilitada,
  alAplicarReceta,
}: {
  iaHabilitada: boolean;
  alAplicarReceta: (datos: ResultadoRecetaIa, archivosOriginales: ArchivoPedidoElegido[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [elegidos, setElegidos] = useState<ArchivoPedidoElegido[]>([]);
  const [aclaracion, setAclaracion] = useState("");
  const [resultado, setResultado] = useState<ResultadoRecetaIa | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, iniciar] = useTransition();

  if (!iaHabilitada) {
    return (
      <p className="text-xs text-gris">{TEXTOS_IA.noConfiguradaAviso}</p>
    );
  }

  const alElegir = async (e: ChangeEvent<HTMLInputElement>) => {
    const lista = e.target.files;
    setResultado(null);
    if (!lista || lista.length === 0) return;

    const r = await elegirArchivosPedido(lista, MAX_ARCHIVOS_IA, elegidos);
    e.target.value = "";

    const avisos: string[] = [...r.errores];
    if (r.omitidosPorCupo > 0) {
      avisos.push(`Se omitieron ${r.omitidosPorCupo} archivo(s): podés leer hasta ${MAX_ARCHIVOS_IA} fotos o PDF juntos con IA.`);
    }
    if (r.validos.length > 0) {
      setElegidos((prev) => [...prev, ...r.validos]);
    }
    setError(avisos.length > 0 ? avisos.join(" ") : null);
  };

  const quitar = (clave: string) => {
    setElegidos((prev) => prev.filter((item) => claveArchivoElegido(item.archivo) !== clave));
    setError(null);
  };

  const leer = () => {
    if (elegidos.length === 0 || procesando) return;
    setError(null);
    setResultado(null);
    const originales = [...elegidos];

    iniciar(async () => {
      const preparados = await prepararArchivosParaIa(originales);
      if (!preparados.ok) {
        setError(preparados.error);
        return;
      }
      const fd = new FormData();
      for (const archivo of preparados.archivos) {
        fd.append("archivos", archivo);
      }
      if (aclaracion.trim()) fd.set("textoAclaracion", aclaracion.trim());

      const r = await leerRecetaConIa(fd);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setResultado(r.datos);
      alAplicarReceta(r.datos, originales);
    });
  };

  return (
    <div className="panel space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="subtitulo">{TEXTOS_IA.leerRecetaBtn}</h3>
        <span className="text-xs text-gris">
          Hasta {MAX_ARCHIVOS_IA} fotos o PDF juntas (JPG, PNG, WebP o PDF, máx. 4 MB c/u). Luego se adjuntan solas al pedido.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="ia-receta-archivo" className="sr-only">
          Elegir una o varias imágenes o PDF de receta para lectura con IA
        </label>
        <input
          ref={inputRef}
          id="ia-receta-archivo"
          type="file"
          multiple
          disabled={procesando || elegidos.length >= MAX_ARCHIVOS_IA}
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="max-w-full text-sm file:mr-3 file:rounded-[var(--radius-chico)] file:border file:border-linea file:bg-superficie-2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-oscuro"
          onChange={alElegir}
        />
        <input
          type="text"
          aria-label="Aclaración opcional para la lectura de receta"
          placeholder="Aclaración opcional…"
          className="campo max-w-xs"
          maxLength={200}
          value={aclaracion}
          onChange={(e) => setAclaracion(e.target.value)}
        />
        <button type="button" className="boton-sec" disabled={elegidos.length === 0 || procesando} onClick={leer}>
          {procesando ? TEXTOS_IA.procesando : TEXTOS_IA.leerRecetaBtn}
        </button>
      </div>

      {elegidos.length > 0 && (
        <ul className="space-y-1 rounded-[var(--radius-chico)] bg-superficie-2 p-2.5 text-xs">
          {elegidos.map((item) => {
            const clave = claveArchivoElegido(item.archivo);
            return (
              <li key={clave} className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-tinta [overflow-wrap:anywhere]">
                  {item.nombre} <span className="text-gris">({tamanoLegible(item.archivo.size)})</span>
                </span>
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => quitar(clave)}
                  className="font-semibold text-bordo underline-offset-4 hover:underline"
                >
                  Quitar
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div aria-live="polite">{error && <p className="text-sm font-semibold text-error">{error}</p>}</div>

      {resultado && (
        <div className="space-y-2 border-t border-linea-suave pt-3 text-sm">
          <p className="aviso aviso-ok">{TEXTOS_IA.recetaPrecargada}</p>

          {resultado.fechaPrescripcion && (
            <p className="text-xs text-gris">
              Fecha de la receta detectada: <strong>{fechaCorta(resultado.fechaPrescripcion)}</strong> (la fecha de
              recepción del pedido queda fija en el día de hoy).
            </p>
          )}

          {resultado.afiliadoEsConfidencial ? (
            <p className="text-xs text-gris">
              Afiliado confidencial identificado por código:{" "}
              <strong>{resultado.afiliadoCodigo ?? "sin código asignado"}</strong>.
            </p>
          ) : resultado.afiliadoSugeridoId ? (
            <p className="text-xs text-gris">Afiliado preseleccionado por coincidencia de DNI en el padrón.</p>
          ) : (
            <p className="text-xs text-gris">
              No pudimos asociar la receta a un afiliado automáticamente; elegilo en el buscador.
            </p>
          )}

          {resultado.difiereHabitual && (
            <div role="alert" className="aviso aviso-atencion space-y-1">
              <p className="font-semibold">{TEXTOS_IA.alertaDifiereHabitual}</p>
              {resultado.alertasHabitual.map((al, idx) => (
                <p key={idx} className="text-xs">
                  {al}
                </p>
              ))}
            </div>
          )}

          {resultado.avisos.map((av, idx) => (
            <p key={idx} className="aviso aviso-atencion text-xs">
              {av}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
