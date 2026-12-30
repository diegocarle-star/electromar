import type { Metadata } from "next";
import { Subnavegacion } from "@/components/coberturas/subnavegacion";
import { VistaPedidos } from "@/components/coberturas/pedidos/vista-pedidos";
import { exigirCoberturas } from "@/lib/auth";
import { FILTROS_INICIALES_BANDEJA, type RespuestaBandeja } from "@/lib/coberturas/bandeja-pedidos";
import { leerBandeja } from "@/lib/coberturas/bandeja-pedidos-lectura";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { importacionAbierta } from "@/lib/coberturas/cierres";
import { TEXTOS } from "@/lib/coberturas/textos";
import { getCierres } from "@/lib/coberturas-cierres";

export const metadata: Metadata = { title: TEXTOS_PEDIDOS.titulo };

// Bandeja de pedidos (reemplaza las 6 hojas del Excel). Abre en "En curso" con
// la primera página de 50: el resto (buscar, filtrar, paginar, Excel) se pide
// a la base por Server Action. Los confidenciales llegan con su código y sin DNI.
export default async function PedidosPage() {
  const usuario = await exigirCoberturas();
  const puedeImportar = importacionAbierta((await getCierres()).pedidos);
  let inicial: RespuestaBandeja | null = null;
  try {
    inicial = await leerBandeja(FILTROS_INICIALES_BANDEJA, 1);
  } catch (e) {
    console.error("pedidos:", e instanceof Error ? e.message : "error");
  }

  return (
    <div className="pantalla-ancha">
      <h2 className="titulo">{TEXTOS_PEDIDOS.titulo}</h2>
      <p className="bajada">{TEXTOS_PEDIDOS.bajada}</p>
      <p className="aviso aviso-atencion mt-4 max-w-[62ch]">{TEXTOS.privacidad}</p>
      <div className="mt-6">
        <Subnavegacion actual="/coberturas/pedidos" />
        {inicial ? (
          <VistaPedidos inicial={inicial} usuarioId={usuario.id} puedeImportar={puedeImportar} />
        ) : (
          <p role="alert" className="aviso aviso-error">
            {TEXTOS.errorCarga}
          </p>
        )}
      </div>
    </div>
  );
}
