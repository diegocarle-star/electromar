import Link from "next/link";
import { EtiquetaSolicitud } from "@/components/coberturas/formularios/etiqueta-solicitud";
import { textoEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { hrefDetalle } from "@/lib/coberturas/formularios/bandeja";
import { TEXTOS_MEDICO as T } from "@/lib/coberturas/formularios/medico-textos";
import type { FilaBandeja } from "@/lib/coberturas/formularios/tipos";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

// Un formulario de la lista. Un confidencial va con su código (nunca el
// nombre) y ninguna fila lleva DNI, diagnóstico ni medicación.
export function FilaBandejaMedico({ fila: f }: { fila: FilaBandeja }) {
  const revisado = f.estado !== "pendiente";
  return (
    <li className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-oscuro [overflow-wrap:anywhere]">{f.afiliado}</span>
          {f.confidencial && <span className="text-xs font-semibold text-gris">{T.confidencial}</span>}
          {revisado && <EtiquetaSolicitud estado={f.estado} />}
          {f.propia && <span className="text-xs font-semibold text-gris">{T.propia}</span>}
        </div>
        <p className="text-sm text-gris">
          {[textoEnteEntidad(f.ente, f.entidad), T.cantidadMedicamentos(f.cantidad_medicamentos)].filter(Boolean).join(" · ")}
          {" · "}
          <span className={f.hay_cambio_dosis ? "font-semibold text-bordo" : undefined}>
            {f.hay_cambio_dosis ? T.conCambioDosis : T.sinCambioDosis}
          </span>
        </p>
        <p className="text-xs text-gris">{T.cargadoPor(f.cargado_por, formatoFechaHoraAR(f.cargado_en))}</p>
        {revisado && f.decidido_por && f.decidido_en && (
          <p className="text-xs text-gris">{T.decididoPor(f.estado === "autorizado", f.decidido_por, formatoFechaHoraAR(f.decidido_en))}</p>
        )}
      </div>
      {/* Sin prefetch: abrir el detalle anota un acceso, y solo debe pasar cuando la persona lo abre. */}
      <Link href={hrefDetalle(f.id)} prefetch={false} className={revisado ? "boton-sec" : "boton"}>
        {revisado ? T.abrirRevisado : T.abrir}
      </Link>
    </li>
  );
}
