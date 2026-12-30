import type { Metadata } from "next";
import Link from "next/link";
import { exigirCoberturas } from "@/lib/auth";
import { TEXTOS_IMPORTAR } from "@/lib/coberturas/importar/textos";
import { TEXTOS_IMPORTAR_PEDIDOS } from "@/lib/coberturas/importar-pedidos/textos";
import { AvisoImportacionCerrada } from "@/components/coberturas/aviso-importacion-cerrada";
import { CerrarImportacion } from "@/components/coberturas/cerrar-importacion";
import { ImportadorPadron } from "@/components/coberturas/importador-padron";
import { Subnavegacion } from "@/components/coberturas/subnavegacion";
import { puedeCerrarImportacion } from "@/lib/coberturas/cierres";
import { getCierres, hayDatosImportados } from "@/lib/coberturas-cierres";

export const metadata: Metadata = { title: TEXTOS_IMPORTAR.titulo };

// Importar el Excel del padrón: se lee en el navegador, se muestra una vista
// previa y se manda por lotes a la base (cob_importar_padron, idempotente por DNI).
export default async function ImportarPage() {
  await exigirCoberturas();
  const { padron, pedidos } = await getCierres();
  const puedeCerrar = puedeCerrarImportacion(padron === null && (await hayDatosImportados("padron")), padron);
  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">{TEXTOS_IMPORTAR.titulo}</h2>
      <p className="bajada">{TEXTOS_IMPORTAR.bajada}</p>
      <div className="mt-6">
        <Subnavegacion actual="/coberturas/importar" />
        {padron ? (
          <AvisoImportacionCerrada cual="padron" cierre={padron} />
        ) : (
          <>
            {pedidos === null && (
              <p className="aviso mb-6">
                {TEXTOS_IMPORTAR_PEDIDOS.importarDesdePadronAviso}{" "}
                <Link
                  href="/coberturas/pedidos/importar"
                  className="font-semibold text-bordo underline underline-offset-4"
                >
                  {TEXTOS_IMPORTAR_PEDIDOS.importarDesdePadronEnlace}
                </Link>
              </p>
            )}
            <ImportadorPadron />
            {puedeCerrar && <CerrarImportacion cual="padron" />}
          </>
        )}
      </div>
    </div>
  );
}
