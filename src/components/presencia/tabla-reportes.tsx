"use client";

// Reportes de presencia: 4 números del período, tabla con la persona fija a
// la izquierda, export CSV / Excel, promedios (semana / mes) y calendario
// semanal. Las filas llegan ya filtradas por el servidor; el export usa lo
// que se ve. Sin datos de afiliados. Voseo.

import { useState } from "react";
import { exportarReporteCSV, exportarReporteExcel } from "@/app/(portal)/presencia/reportes-acciones";
import { duracionMinutos, fechaCorta, horaVisible } from "@/lib/presencia/formato";
import { resumirPeriodo } from "@/lib/presencia/resumen-periodo";
import { TEXTOS_AUSENCIAS_APARTE } from "@/lib/inasistencias/textos";
import { NOMBRE_ESTADO_VISTA, TEXTOS } from "@/lib/presencia/textos";
import { tonoEstadoDia } from "@/lib/presencia/vista";
import { CalendarioSemanal } from "./calendario-semanal";
import { MarcaPermiso } from "@/components/permisos-horas/marca-permiso";
import { Etiqueta } from "./etiqueta";
import { PromediosReportes } from "./promedios-reportes";
import { cargarSheetJS, descargar, filasExport } from "./reportes-export";
import type { AgregadoReporteTabla, FilaReporteTabla, FilaSemanal } from "./reportes-tipos";

export type { AgregadoReporteTabla, CeldaSemanal, FilaReporteTabla, FilaSemanal } from "./reportes-tipos";

function Cifra({ numero, texto }: { numero: string | number; texto: string }) {
  return (
    <div className="cifra">
      <span className="cifra-numero">{numero}</span>
      <span className="cifra-texto">{texto}</span>
    </div>
  );
}

function CifrasPeriodo({ filas }: { filas: FilaReporteTabla[] }) {
  const r = resumirPeriodo(filas);
  const aparte = TEXTOS_AUSENCIAS_APARTE.linea(r.justificadas, r.avisadas, r.vacaciones);
  return (
    <div>
      <div className="cifras" role="group" aria-label="Resumen del período">
        <Cifra numero={duracionMinutos(r.minutos_total)} texto="Horas totales" />
        <Cifra numero={TEXTOS.cumplimientoPct(r.cumplimiento_pct)} texto="Cumplimiento promedio" />
        <Cifra numero={r.tardanzas} texto="Tardanzas" />
        <Cifra numero={r.ausentes} texto="Ausencias" />
      </div>
      {aparte ? <p className="mt-2 text-sm text-gris">{aparte}</p> : null}
    </div>
  );
}

function TablaFilas({ filas }: { filas: FilaReporteTabla[] }) {
  return (
    <div className="tabla-contenedor">
      <table className="tabla-presencia w-full min-w-[940px]">
        <thead>
          <tr>
            <th className="col-fija">Persona</th>
            <th>Fecha</th>
            <th>Estado</th>
            <th className="num">Horas hechas</th>
            <th className="num">Activo</th>
            <th className="num">Inactivo</th>
            <th className="num">Esperadas</th>
            <th className="num">Cumplimiento</th>
            <th className="num">Primera vista</th>
            <th className="num">Última vista</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={`${f.perfil_id}|${f.fecha}`}>
              <td className="col-fija">
                <span className="block font-semibold text-oscuro">{f.perfil_nombre}</span>
                {f.perfil_usuario ? <span className="block text-sm text-gris">{f.perfil_usuario}</span> : null}
              </td>
              <td className="whitespace-nowrap">{fechaCorta(f.fecha)}</td>
              <td>
                <span className="inline-flex flex-wrap items-center gap-1">
                  <Etiqueta tono={tonoEstadoDia(f.estado)}>{NOMBRE_ESTADO_VISTA[f.estado] ?? f.estado}</Etiqueta>
                  <MarcaPermiso permisos={f.permisos} />
                </span>
              </td>
              <td className="num font-semibold text-oscuro">{duracionMinutos(f.minutos_total)}</td>
              <td className="num">{duracionMinutos(f.minutos_activo)}</td>
              <td className="num">{duracionMinutos(f.minutos_inactivo)}</td>
              <td className="num">{duracionMinutos(f.minutos_esperados)}</td>
              <td className="num">{TEXTOS.cumplimientoPct(f.cumplimiento_pct)}</td>
              <td className="num">{horaVisible(f.primera_vista)}</td>
              <td className="num">{horaVisible(f.ultima_vista)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TablaReportes({
  filas,
  promediosSemana,
  promediosMes,
  calendarioSemanal,
}: {
  filas: FilaReporteTabla[];
  promediosSemana: AgregadoReporteTabla[];
  promediosMes: AgregadoReporteTabla[];
  calendarioSemanal: FilaSemanal[];
}) {
  const [exportandoCsv, setExportandoCsv] = useState(false);
  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const datosExport = filasExport(filas);

  const exportarCsv = async () => {
    if (datosExport.length === 0) return;
    setExportandoCsv(true);
    setError(null);
    try {
      const r = await exportarReporteCSV(datosExport);
      descargar(r.nombreArchivo, r.contenido, "text/csv;charset=utf-8");
    } catch {
      setError("No se pudo exportar el CSV. Probá de nuevo.");
    } finally {
      setExportandoCsv(false);
    }
  };

  const exportarExcel = async () => {
    if (datosExport.length === 0) return;
    setExportandoExcel(true);
    setError(null);
    try {
      const r = await exportarReporteExcel(datosExport);
      const X = await cargarSheetJS();
      const libro = X.utils.book_new();
      X.utils.book_append_sheet(libro, X.utils.json_to_sheet(r.filas), "Presencia");
      X.writeFile(libro, r.nombreArchivo);
    } catch {
      setError("No se pudo exportar el Excel. Probá de nuevo.");
    } finally {
      setExportandoExcel(false);
    }
  };

  return (
    <div className="grid gap-6">
      <CifrasPeriodo filas={filas} />

      <section aria-labelledby="reportes-detalle">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 id="reportes-detalle" className="subtitulo">
            Día por día
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton-sec" onClick={exportarCsv} disabled={exportandoCsv || datosExport.length === 0}>
              {exportandoCsv ? "Exportando…" : "Exportar CSV"}
            </button>
            <button type="button" className="boton-sec" onClick={exportarExcel} disabled={exportandoExcel || datosExport.length === 0}>
              {exportandoExcel ? "Exportando…" : "Exportar Excel"}
            </button>
          </div>
        </div>
        {error ? (
          <p role="status" className="aviso aviso-error mb-3">
            {error}
          </p>
        ) : null}
        {filas.length === 0 ? <p className="aviso">No hay datos para este filtro.</p> : <TablaFilas filas={filas} />}
      </section>

      <PromediosReportes semana={promediosSemana} mes={promediosMes} />
      <CalendarioSemanal calendario={calendarioSemanal} />
    </div>
  );
}
