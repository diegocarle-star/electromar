"use client";

// Histórico de /mi-jornada: pestañas 30 / 90 días, 4 números grandes y el
// detalle en una línea más chica. Recibe los resúmenes ya calculados.

import { useState } from "react";
import { duracionMinutos } from "@/lib/presencia/formato";
import type { ResumenPeriodo } from "@/lib/presencia/resumen-periodo";
import { TEXTOS_AUSENCIAS_APARTE } from "@/lib/inasistencias/textos";
import { TEXTOS, TEXTOS_MI_JORNADA as T } from "@/lib/presencia/textos";
import { idPanel, idPestana, Pestanas } from "./pestanas";

type Periodo = "30" | "90";
const ID_BASE = "jornada-historico";

function Cifra({ numero, texto }: { numero: string | number; texto: string }) {
  return (
    <div className="cifra">
      <span className="cifra-numero">{numero}</span>
      <span className="cifra-texto">{texto}</span>
    </div>
  );
}

function Detalle({ resumen }: { resumen: ResumenPeriodo }) {
  const partes = [
    `${T.incompletos}: ${resumen.incompletos}`,
    `${T.salidaAnticipada}: ${resumen.salida_anticipada}`,
    `${T.minutosConectados}: ${duracionMinutos(resumen.minutos_total)} de ${duracionMinutos(resumen.minutos_esperados)}`,
    `${T.promedioDiario}: ${duracionMinutos(resumen.promedio_diario_min)}`,
    TEXTOS_AUSENCIAS_APARTE.linea(resumen.justificadas, resumen.avisadas, resumen.vacaciones), // "" si no hay
  ].filter(Boolean);
  return <p className="mt-3 text-sm text-gris">{partes.join(" · ")}</p>;
}

export function JornadaHistorico({ historico30, historico90 }: { historico30: ResumenPeriodo; historico90: ResumenPeriodo }) {
  const [periodo, setPeriodo] = useState<Periodo>("30");
  const resumen = periodo === "30" ? historico30 : historico90;
  return (
    <section className="panel" aria-labelledby="jornada-historico-titulo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="jornada-historico-titulo" className="subtitulo">
          {T.historico}
        </h3>
        <Pestanas
          etiqueta={T.historicoPeriodos}
          idBase={ID_BASE}
          valor={periodo}
          alCambiar={setPeriodo}
          opciones={[
            { valor: "30", texto: T.periodos[30] },
            { valor: "90", texto: T.periodos[90] },
          ]}
        />
      </div>
      <div role="tabpanel" id={idPanel(ID_BASE, periodo)} aria-labelledby={idPestana(ID_BASE, periodo)} className="mt-4">
        <div className="cifras">
          <Cifra numero={resumen.dias_trabajados} texto={T.diasTrabajados} />
          <Cifra numero={resumen.tardanzas} texto={T.tardanzas} />
          <Cifra numero={resumen.ausentes} texto={T.ausencias} />
          <Cifra numero={TEXTOS.cumplimientoPct(resumen.cumplimiento_pct)} texto={T.cumplimiento} />
        </div>
        <Detalle resumen={resumen} />
      </div>
    </section>
  );
}
