import type { Metadata } from "next";
import Link from "next/link";
import { AvisoImportacionCerrada } from "@/components/coberturas/aviso-importacion-cerrada";
import { CerrarImportacion } from "@/components/coberturas/cerrar-importacion";
import { ImportadorPedidos } from "@/components/coberturas/pedidos/importador-pedidos";
import { exigirCoberturas } from "@/lib/auth";
import { puedeCerrarImportacion } from "@/lib/coberturas/cierres";
import { TEXTOS_IMPORTAR_PEDIDOS as T } from "@/lib/coberturas/importar-pedidos/textos";
import { getCierres, hayDatosImportados } from "@/lib/coberturas-cierres";

export const metadata: Metadata = { title: T.titulo };

// Importador único del Excel histórico de cotizaciones y pedidos: se procesa
// en el navegador con SheetJS (raw: true) y se envía en lotes idempotentes.
export default async function ImportarPedidosPage() {
  await exigirCoberturas();
  const { pedidos } = await getCierres();
  const puedeCerrar = puedeCerrarImportacion(pedidos === null && (await hayDatosImportados("pedidos")), pedidos);
  return (
    <div className="pantalla-ancha space-y-6">
      <div>
        <Link
          href="/coberturas/pedidos"
          className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline"
        >
          ← {T.volverAPedidos}
        </Link>
        <h2 className="titulo mt-2">{T.titulo}</h2>
        <p className="bajada">{T.bajada}</p>
      </div>
      {pedidos ? (
        <AvisoImportacionCerrada cual="pedidos" cierre={pedidos} />
      ) : (
        <>
          <ImportadorPedidos />
          {puedeCerrar && <CerrarImportacion cual="pedidos" />}
        </>
      )}
    </div>
  );
}
