import type { Metadata } from "next";
import { exigirCoberturas } from "@/lib/auth";
import { getPadron, type Padron } from "@/lib/coberturas";
import { armarBandeja, filasParaExcel, nombreArchivoExcel, type FilaPadron } from "@/lib/coberturas/padron";
import { TEXTOS } from "@/lib/coberturas/textos";
import { BotonExcel } from "@/components/coberturas/boton-excel";
import { Subnavegacion } from "@/components/coberturas/subnavegacion";
import { RechazadosParaCorregir } from "@/components/coberturas/formularios/rechazados-para-corregir";
import { getRechazadosParaCorregir } from "@/lib/coberturas/formularios-lectura";
import { SeccionPlegable } from "@/components/coberturas/seccion-plegable";
import { TablaPadron } from "@/components/coberturas/tabla-padron";

export const metadata: Metadata = { title: TEXTOS.vencimientos };

function Seccion({ id, titulo, filas }: { id: string; titulo: string; filas: FilaPadron[] }) {
  return (
    <SeccionPlegable id={id} titulo={titulo} cantidad={filas.length}>
      {filas.length === 0 ? <p className="aviso">{TEXTOS.vacioSeccion}</p> : <TablaPadron filas={filas} titulo={titulo} />}
    </SeccionPlegable>
  );
}

// Bandeja de vencimientos: de los afiliados activos, los vencidos, los que
// vencen en 30 días o menos, los que dicen "SI" sin fecha y los que no tienen
// formulario.
export default async function VencimientosPage() {
  await exigirCoberturas();
  let padron: Padron | null = null;
  try {
    padron = await getPadron();
  } catch (e) {
    console.error("vencimientos:", e instanceof Error ? e.message : "error");
  }
  const rechazados = await getRechazadosParaCorregir();
  const bandeja = padron ? armarBandeja(padron.filas) : null;
  const todas = bandeja ? [...bandeja.vencidos, ...bandeja.porVencer, ...bandeja.sinDato, ...bandeja.sinFormulario] : [];

  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">{TEXTOS.vencimientos}</h2>
      <p className="bajada">{TEXTOS.bajadaVencimientos}</p>
      <p className="aviso aviso-atencion mt-4 max-w-[62ch]">{TEXTOS.privacidad}</p>
      <div className="mt-6">
        <Subnavegacion actual="/coberturas/vencimientos" />
        <RechazadosParaCorregir rechazados={rechazados} />
        {!padron || !bandeja ? (
          <p role="alert" className="aviso aviso-error">
            {TEXTOS.errorCarga}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {bandeja.vencidos.length + bandeja.porVencer.length === 0 ? (
                <p role="status" className="aviso aviso-ok">
                  {TEXTOS.todoAlDia}
                </p>
              ) : (
                <span />
              )}
              <BotonExcel filas={filasParaExcel(todas)} hoja="Vencimientos" archivo={nombreArchivoExcel("vencimientos", padron.hoy)} />
            </div>
            <Seccion id="cob-vencidos" titulo={TEXTOS.tituloVencidos} filas={bandeja.vencidos} />
            <Seccion id="cob-por-vencer" titulo={TEXTOS.tituloPorVencer} filas={bandeja.porVencer} />
            <Seccion id="cob-sin-dato" titulo={TEXTOS.tituloSinDato} filas={bandeja.sinDato} />
            <Seccion id="cob-sin-formulario" titulo={TEXTOS.tituloSinFormulario} filas={bandeja.sinFormulario} />
          </>
        )}
      </div>
    </div>
  );
}
