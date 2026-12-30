import type { Metadata } from "next";
import Link from "next/link";
import { FormNuevoPedido } from "@/components/coberturas/pedidos/form-nuevo-pedido";
import { exigirCoberturas } from "@/lib/auth";
import { getDatosNuevoPedido, type DatosNuevoPedidoVista } from "@/lib/coberturas-pedidos";
import { estaIaConfigurada } from "@/lib/coberturas/ia/gemini";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { TEXTOS } from "@/lib/coberturas/textos";

export const metadata: Metadata = { title: TEXTOS_PEDIDOS.nuevoPedido };

export default async function NuevoPedidoPage({
  searchParams,
}: {
  searchParams: Promise<{ afiliado?: string }>;
}) {
  await exigirCoberturas();
  const { afiliado } = await searchParams;
  const afiliadoInicialId = afiliado && /^[1-9]\d{0,15}$/.test(afiliado) ? Number(afiliado) : null;
  const iaHabilitada = estaIaConfigurada();

  let datos: DatosNuevoPedidoVista | null = null;
  try {
    datos = await getDatosNuevoPedido();
  } catch (e) {
    console.error("nuevo pedido:", e instanceof Error ? e.message : "error");
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/coberturas/pedidos" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          ← {TEXTOS_PEDIDOS.volverAPedidos}
        </Link>
        <h2 className="titulo mt-3">{TEXTOS_PEDIDOS.nuevoPedido}</h2>
        <p className="bajada">{TEXTOS_PEDIDOS.bajadaNuevo}</p>
        <p className="aviso aviso-atencion mt-3 max-w-[62ch]">{TEXTOS.privacidad}</p>
      </div>

      {datos ? (
        <FormNuevoPedido
          afiliados={datos.afiliados}
          drogas={datos.drogas}
          hoy={datos.hoy}
          afiliadoInicialId={afiliadoInicialId}
          iaHabilitada={iaHabilitada}
        />
      ) : (
        <p role="alert" className="aviso aviso-error">
          {TEXTOS.errorCarga}
        </p>
      )}
    </div>
  );
}
