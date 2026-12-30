import type { Metadata } from "next";
import { exigirCoberturas } from "@/lib/auth";
import { getPadron, type Padron } from "@/lib/coberturas";
import { TEXTOS } from "@/lib/coberturas/textos";
import { Subnavegacion } from "@/components/coberturas/subnavegacion";
import { VistaPadron } from "@/components/coberturas/vista-padron";

export const metadata: Metadata = { title: TEXTOS.nombre };

// Padrón de Coberturas especiales (datos de salud). Sin el permiso (aunque sea
// admin), al inicio. Las filas llegan con el nombre ya resuelto: un
// confidencial aparece con su código.
export default async function PadronPage() {
  await exigirCoberturas();
  let padron: Padron | null = null;
  try {
    padron = await getPadron();
  } catch (e) {
    console.error("padron:", e instanceof Error ? e.message : "error");
  }

  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">{TEXTOS.padron}</h2>
      <p className="bajada">{TEXTOS.bajadaPadron}</p>
      <p className="aviso aviso-atencion mt-4 max-w-[62ch]">{TEXTOS.privacidad}</p>
      <div className="mt-6">
        <Subnavegacion actual="/coberturas" />
        {padron ? (
          <VistaPadron filas={padron.filas} hoy={padron.hoy} />
        ) : (
          <p role="alert" className="aviso aviso-error">
            {TEXTOS.errorCarga}
          </p>
        )}
      </div>
    </div>
  );
}
