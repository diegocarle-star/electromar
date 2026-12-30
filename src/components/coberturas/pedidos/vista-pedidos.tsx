"use client";

import Link from "next/link";
import { useState } from "react";
import { BotonDesplegar } from "@/components/coberturas/boton-filtro";
import { BotonExcelPedidos } from "@/components/coberturas/pedidos/boton-excel-pedidos";
import { FiltrosPedidosPanel } from "@/components/coberturas/pedidos/filtros-pedidos";
import { PaginadorPedidos } from "@/components/coberturas/pedidos/paginador-pedidos";
import { ResumenKpis } from "@/components/coberturas/pedidos/resumen-kpis";
import { TablaPedidos } from "@/components/coberturas/pedidos/tabla-pedidos";
import { useBandejaPedidos } from "@/components/coberturas/pedidos/usar-bandeja-pedidos";
import { TAMANO_PAGINA_BANDEJA, totalPaginas, type RespuestaBandeja } from "@/lib/coberturas/bandeja-pedidos";
import { TEXTOS_IMPORTAR_PEDIDOS } from "@/lib/coberturas/importar-pedidos/textos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";

// Bandeja de pedidos: la base busca, filtra y pagina (50 por vez); el texto y
// los filtros viajan por Server Action, nunca en la URL. Abre en "En curso".
export function VistaPedidos({ inicial, usuarioId, puedeImportar }: { inicial: RespuestaBandeja; usuarioId: string; puedeImportar: boolean }) {
  const b = useBandejaPedidos(inicial, usuarioId);
  const [verIndicadores, setVerIndicadores] = useState(false);
  const { total, filas, resumen } = b.datos;
  const paginas = totalPaginas(total);
  const desde = (b.pagina - 1) * TAMANO_PAGINA_BANDEJA + 1;
  const hasta = desde + filas.length - 1;
  const soloEnCurso = b.filtrosAplicados.estado === "en_curso" && b.filtrosAplicados.texto === "";

  return (
    <div className="space-y-5">
      <FiltrosPedidosPanel filtros={b.entrada} conteo={resumen?.conteo ?? null} alEscribir={b.escribir} alCambiar={b.cambiarFiltro} />

      {soloEnCurso && <p className="aviso max-w-[70ch]">{TEXTOS_PEDIDOS.avisoEnCurso}</p>}
      {resumen && (
        <div className="space-y-3">
          <div className="min-[900px]:hidden">
            <BotonDesplegar abierto={verIndicadores} controla="ped-indicadores" alPulsar={() => setVerIndicadores((v) => !v)}>
              {TEXTOS_PEDIDOS.verIndicadores}
            </BotonDesplegar>
          </div>
          <div id="ped-indicadores" className={verIndicadores ? "" : "max-[899px]:hidden"}>
            <ResumenKpis kpis={resumen.kpis} sur={resumen.sur} />
          </div>
        </div>
      )}

      <p role="status" className="sr-only">
        {b.cargando ? TEXTOS_PEDIDOS.cargandoPedidos : TEXTOS_PEDIDOS.anuncioResultados(total, b.pagina, paginas)}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gris" aria-hidden="true">
          {b.cargando ? TEXTOS_PEDIDOS.cargandoPedidos : filas.length > 0 ? TEXTOS_PEDIDOS.mostrandoRango(desde, hasta, total) : ""}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {puedeImportar && (
            <Link href="/coberturas/pedidos/importar" className="boton-sec">
              {TEXTOS_IMPORTAR_PEDIDOS.importarHistoricoBoton}
            </Link>
          )}
          <BotonExcelPedidos filtros={b.filtrosAplicados} deshabilitado={b.cargando || b.escribiendo || total === 0} />
        </div>
      </div>

      {b.error ? (
        <div role="alert" className="aviso aviso-error flex flex-wrap items-center gap-3">
          <span>{b.error}</span>
          <button type="button" className="boton-sec" onClick={b.reintentar}>
            {TEXTOS_PEDIDOS.reintentar}
          </button>
        </div>
      ) : filas.length === 0 ? (
        <p className="aviso">{b.cargando ? TEXTOS_PEDIDOS.cargandoPedidos : TEXTOS_PEDIDOS.sinResultados}</p>
      ) : (
        <div aria-busy={b.cargando} className={b.cargando ? "opacity-60 transition-opacity" : "transition-opacity"}>
          <TablaPedidos filas={filas} titulo={TEXTOS_PEDIDOS.titulo} />
        </div>
      )}

      <PaginadorPedidos pagina={b.pagina} paginas={paginas} ocupado={b.cargando} alIr={b.irAPagina} />
    </div>
  );
}
