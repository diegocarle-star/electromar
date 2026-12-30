"use client";

import { useCallback, useState } from "react";
import type { Droga } from "@/lib/coberturas";
import type { ProductoAlfaBeta, ResumenAlfaBeta } from "@/lib/coberturas/alfabeta-tipos";
import { TEXTOS } from "@/lib/coberturas/textos";
import { EditorDrogas } from "@/components/coberturas/editor-drogas";
import type { BorradorDroga } from "@/components/coberturas/form-droga";
import { PanelAlfaBeta } from "@/components/coberturas/panel-alfabeta";

const precioATexto = (n: number | null) => (n === null ? "" : n.toFixed(2).replace(".", ","));

export function VademecumSeccionDrogas({
  drogas,
  resumenAlfaBeta,
  iaHabilitada,
}: {
  drogas: Droga[];
  resumenAlfaBeta: ResumenAlfaBeta | null;
  iaHabilitada: boolean;
}) {
  const [precarga, setPrecarga] = useState<{ seq: number; borrador: BorradorDroga } | null>(null);

  const agregarDesdeAlfaBeta = useCallback((p: ProductoAlfaBeta) => {
    const nombreDroga = (p.drogasTexto || p.monodrogaTexto || p.nombreComercial).slice(0, 120);
    setPrecarga((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      borrador: {
        id: null,
        nombre: nombreDroga,
        presentacion: (p.presentacion ?? "").slice(0, 120),
        recuperoSur: "no",
        permiteAlternativo: true,
        precioGuia: precioATexto(p.precioSugerido),
        precioMisValidaciones: "",
        activo: p.activo,
        alfabetaRegistro: p.nroRegistro,
      },
    }));
    const seccion = document.getElementById("cob-drogas");
    seccion?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <div className="space-y-10">
      <section aria-labelledby="cob-alfabeta">
        <h3 id="cob-alfabeta" className="subtitulo mb-3">
          Catálogo Alfa Beta Argentina
        </h3>
        <PanelAlfaBeta resumen={resumenAlfaBeta} alAgregarASur={agregarDesdeAlfaBeta} />
      </section>
      <section aria-labelledby="cob-drogas">
        <h3 id="cob-drogas" className="subtitulo mb-3">
          {TEXTOS.tituloDrogas}
        </h3>
        <EditorDrogas
          key={precarga?.seq ?? 0}
          drogas={drogas}
          iaHabilitada={iaHabilitada}
          borradorInicial={precarga?.borrador ?? null}
        />
      </section>
    </div>
  );
}
