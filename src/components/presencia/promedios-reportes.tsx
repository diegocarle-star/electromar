"use client";

// Promedios por persona de la semana (7 días) y del mes (30 días) en una sola
// tabla, con dos pestañas. Horas en "h min".

import { useState } from "react";
import { duracionMinutos } from "@/lib/presencia/formato";
import { TEXTOS_AUSENCIAS_APARTE } from "@/lib/inasistencias/textos";
import { TEXTOS } from "@/lib/presencia/textos";
import { idPanel, idPestana, Pestanas } from "./pestanas";
import type { AgregadoReporteTabla } from "./reportes-tipos";

type Periodo = "semana" | "mes";
const ID_BASE = "reportes-promedios";

function Tabla({ agregados }: { agregados: AgregadoReporteTabla[] }) {
  if (agregados.length === 0) return <p className="aviso">{TEXTOS.sinDatos}</p>;
  return (
    <div className="tabla-contenedor">
      <table className="tabla-presencia w-full min-w-[720px]">
        <thead>
          <tr>
            <th className="col-fija">Persona</th>
            <th className="num">Días trabajados</th>
            <th className="num">Tardanzas</th>
            <th className="num">Ausencias</th>
            <th className="num">Horas hechas</th>
            <th className="num">Horas esperadas</th>
            <th className="num">Cumplimiento</th>
            <th className="num">Promedio por día</th>
          </tr>
        </thead>
        <tbody>
          {agregados.map((a) => (
            <tr key={a.perfil_id}>
              <td className="col-fija font-semibold text-oscuro">{a.perfil_nombre}</td>
              <td className="num">{a.dias_trabajados}</td>
              <td className="num">{a.tardanzas}</td>
              <td className="num">
                {a.ausentes}
                {a.justificadas + a.avisadas + a.vacaciones > 0 ? (
                  <span className="block text-xs font-normal text-gris">{TEXTOS_AUSENCIAS_APARTE.linea(a.justificadas, a.avisadas, a.vacaciones)}</span>
                ) : null}
              </td>
              <td className="num">{duracionMinutos(a.minutos_total)}</td>
              <td className="num">{duracionMinutos(a.minutos_esperados)}</td>
              <td className="num">{TEXTOS.cumplimientoPct(a.cumplimiento_pct)}</td>
              <td className="num">{duracionMinutos(a.promedio_diario_min)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PromediosReportes({ semana, mes }: { semana: AgregadoReporteTabla[]; mes: AgregadoReporteTabla[] }) {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  return (
    <section className="panel" aria-labelledby="reportes-promedios-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="reportes-promedios-titulo" className="subtitulo">
          Promedios por persona
        </h3>
        <Pestanas
          etiqueta="Período de los promedios"
          idBase={ID_BASE}
          valor={periodo}
          alCambiar={setPeriodo}
          opciones={[
            { valor: "semana", texto: "Semana (7 días)" },
            { valor: "mes", texto: "Mes (30 días)" },
          ]}
        />
      </div>
      <div role="tabpanel" id={idPanel(ID_BASE, periodo)} aria-labelledby={idPestana(ID_BASE, periodo)} className="mt-4">
        <Tabla agregados={periodo === "semana" ? semana : mes} />
      </div>
    </section>
  );
}
