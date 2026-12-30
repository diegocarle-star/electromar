import type { Metadata } from "next";
import { exigirCoberturas } from "@/lib/auth";
import { getCatalogos, type Catalogos } from "@/lib/coberturas";
import { getResumenAlfaBeta } from "@/lib/coberturas/alfabeta-db";
import { estaIaConfigurada } from "@/lib/coberturas/ia/gemini";
import { TEXTOS } from "@/lib/coberturas/textos";
import { EditorCatalogo } from "@/components/coberturas/editor-catalogo";
import { Subnavegacion } from "@/components/coberturas/subnavegacion";
import { VademecumSeccionDrogas } from "@/components/coberturas/vademecum-contenido";

export const metadata: Metadata = { title: TEXTOS.vademecum };

// Vademécum (catálogo Alfa Beta + drogas con recupero SUR y precios de
// referencia) y catálogo de droguerías.
export default async function VademecumPage() {
  await exigirCoberturas();
  const iaHabilitada = estaIaConfigurada();
  let catalogos: Catalogos | null = null;
  let resumenAlfaBeta = null;
  try {
    [catalogos, resumenAlfaBeta] = await Promise.all([getCatalogos(), getResumenAlfaBeta()]);
  } catch (e) {
    console.error("vademecum:", e instanceof Error ? e.message : "error");
  }

  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">{TEXTOS.vademecum}</h2>
      <p className="bajada">{TEXTOS.bajadaVademecum}</p>
      <div className="mt-6">
        <Subnavegacion actual="/coberturas/vademecum" />
        {!catalogos ? (
          <p role="alert" className="aviso aviso-error">
            {TEXTOS.errorCarga}
          </p>
        ) : (
          <div className="space-y-10">
            <VademecumSeccionDrogas
              drogas={catalogos.drogas}
              resumenAlfaBeta={resumenAlfaBeta}
              iaHabilitada={iaHabilitada}
            />
            <section aria-labelledby="cob-droguerias">
              <h3 id="cob-droguerias" className="subtitulo mb-3">
                {TEXTOS.tituloDroguerias}
              </h3>
              <EditorCatalogo items={catalogos.droguerias} />
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
