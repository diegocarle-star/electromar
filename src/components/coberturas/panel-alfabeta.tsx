"use client";

import { useRef, useState, useTransition } from "react";
import { importarZipAlfaBetaManual, sincronizarAlfaBetaAhora } from "@/app/(portal)/coberturas/vademecum/acciones";
import type { ProductoAlfaBeta, ResumenAlfaBeta } from "@/lib/coberturas/alfabeta-tipos";
import { BuscadorAlfaBeta } from "@/components/coberturas/buscador-alfabeta";

const formatoFechaHora = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const ETIQUETA_ESTADO: Record<string, string> = {
  ok: "Actualizado",
  sin_cambios: "Sin cambios",
  en_curso: "En curso",
  error: "Error",
};

const ETIQUETA_ORIGEN: Record<string, string> = {
  cron: "Automática",
  manual_remoto: "Manual (Alfa Beta)",
  manual_archivo: "Archivo .zip",
};

export function PanelAlfaBeta({
  resumen,
  alAgregarASur,
}: {
  resumen: ResumenAlfaBeta | null;
  alAgregarASur: (p: ProductoAlfaBeta) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [soloActivos, setSoloActivos] = useState(true);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const sincronizar = () => {
    setMensaje(null);
    setError(null);
    iniciar(async () => {
      const r = await sincronizarAlfaBetaAhora(false);
      if (r.ok) setMensaje(r.mensaje);
      else setError(r.error);
    });
  };

  const subirZip = (archivo: File | null) => {
    if (!archivo) return;
    setMensaje(null);
    setError(null);
    iniciar(async () => {
      const fd = new FormData();
      fd.set("archivo", archivo);
      const r = await importarZipAlfaBetaManual(fd);
      if (inputRef.current) inputRef.current.value = "";
      if (r.ok) setMensaje(r.mensaje);
      else setError(r.error);
    });
  };

  return (
    <div className="panel space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm text-gris">
            Catálogo nacional de drogas, marcas comerciales, presentaciones, troqueles y precios sugeridos de Alfa Beta.
            El control de recetas y pedidos lo usa automáticamente sin pisar tus reglas de recupero SUR.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton chico" disabled={ocupado} onClick={sincronizar}>
            {ocupado ? "Procesando…" : "Sincronizar ahora"}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            id="cob-alfabeta-zip"
            onChange={(e) => subirZip(e.target.files?.[0] ?? null)}
          />
          <button
            type="button"
            className="boton-sec chico"
            disabled={ocupado}
            onClick={() => inputRef.current?.click()}
          >
            Importar .zip manual
          </button>
        </div>
      </div>

      {resumen && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-3">
            <p className="text-xs font-semibold text-gris">Presentaciones activas</p>
            <p className="mt-1 text-xl font-bold text-oscuro">
              {resumen.productosActivos.toLocaleString("es-AR")}
              <span className="ml-1.5 text-xs font-normal text-gris">
                de {resumen.totalProductos.toLocaleString("es-AR")}
              </span>
            </p>
          </div>
          <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-3">
            <p className="text-xs font-semibold text-gris">Monodrogas</p>
            <p className="mt-1 text-xl font-bold text-oscuro">
              {resumen.totalMonodrogas.toLocaleString("es-AR")}
              <span className="ml-1.5 text-xs font-normal text-gris">
                ({resumen.totalPrincipios.toLocaleString("es-AR")} principios)
              </span>
            </p>
          </div>
          <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-3">
            <p className="text-xs font-semibold text-gris">Edición mensual</p>
            <p className="mt-1 text-xl font-bold text-oscuro">
              {resumen.ultimaEdicionMensual ? `Nº ${resumen.ultimaEdicionMensual}` : "Pendiente"}
            </p>
          </div>
          <div className="rounded-[var(--radius-medio)] border border-linea-suave bg-superficie-2 p-3">
            <p className="text-xs font-semibold text-gris">Vinculadas a SUR</p>
            <p className="mt-1 text-xl font-bold text-oscuro">
              {resumen.vinculadasSur.toLocaleString("es-AR")}
            </p>
          </div>
        </div>
      )}

      {mensaje && <p role="status" className="aviso aviso-ok text-sm">{mensaje}</p>}
      {error && <p role="alert" className="aviso aviso-error text-sm">{error}</p>}

      <div className="space-y-3 border-t border-linea-suave pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-oscuro">Consultar catálogo Alfa Beta</h4>
          <label className="flex items-center gap-2 text-xs text-tinta">
            <input
              type="checkbox"
              className="h-4 w-4 accent-oscuro"
              checked={soloActivos}
              onChange={(e) => setSoloActivos(e.target.checked)}
            />
            Solo presentaciones activas
          </label>
        </div>
        <BuscadorAlfaBeta
          id="panel-buscar-alfabeta"
          etiqueta="Buscar droga, marca comercial o troquel"
          soloActivos={soloActivos}
          textoBotonElegir="Agregar a Vademécum SUR"
          alElegir={alAgregarASur}
        />
      </div>

      {resumen && resumen.historial.length > 0 && (
        <details className="border-t border-linea-suave pt-3">
          <summary className="cursor-pointer text-xs font-semibold text-gris hover:text-oscuro">
            Últimas sincronizaciones ({resumen.historial.length})
          </summary>
          <div className="tabla-contenedor mt-2">
            <table className="w-full min-w-[36rem] border-collapse text-left text-xs">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Origen</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Productos</th>
                  <th scope="col">Precios act.</th>
                </tr>
              </thead>
              <tbody>
                {resumen.historial.map((h) => (
                  <tr key={h.id}>
                    <td className="whitespace-nowrap">{formatoFechaHora(h.finalizadoEn ?? h.iniciadoEn)}</td>
                    <td>{ETIQUETA_ORIGEN[h.origen] ?? h.origen}</td>
                    <td>{h.tipoCatalogo ?? "—"}</td>
                    <td>
                      {ETIQUETA_ESTADO[h.estado] ?? h.estado}
                      {h.errorCodigo ? <span className="ml-1 text-error">({h.errorCodigo})</span> : null}
                    </td>
                    <td>{h.productosProcesados.toLocaleString("es-AR")}</td>
                    <td>{h.drogasPrecioActualizado.toLocaleString("es-AR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
