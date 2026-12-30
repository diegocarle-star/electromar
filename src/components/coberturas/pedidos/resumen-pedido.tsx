import Link from "next/link";
import { EtiquetaEstado } from "@/components/coberturas/etiqueta-estado";
import { BotonObservacionesPedido } from "@/components/coberturas/pedidos/boton-observaciones-pedido";
import { EtiquetaSur } from "@/components/coberturas/pedidos/etiqueta-pedido";
import { AvisoAutorizadaHoy, EtiquetaControl } from "@/components/coberturas/pedidos/etiqueta-control";
import type { DetallePedido } from "@/lib/coberturas-pedidos";
import { estaAutorizadaHoy } from "@/lib/coberturas/control-droga";
import { textoEnvase } from "@/lib/coberturas/dosis";
import { esPedidoSoloLectura } from "@/lib/coberturas/estados";
import { textoEnteEntidad } from "@/lib/coberturas/ente-entidad";
import { fechaCorta, formatoDni } from "@/lib/coberturas/formato";
import { diasHastaCompra, diasHastaDispensa } from "@/lib/coberturas/kpis";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda, formatoNumeroAR } from "@/lib/coberturas/pedidos-vista";
import { nombresRepartidos } from "@/lib/coberturas/reparto";
import { totalRecuperableSur } from "@/lib/coberturas/sur";
import { NOMBRE_CIRCUITO, TEXTOS } from "@/lib/coberturas/textos";

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-semibold text-gris">{etiqueta}</dt>
      <dd className="text-tinta [overflow-wrap:anywhere]">{children || <span className="text-gris">{TEXTOS.sinCargar}</span>}</dd>
    </div>
  );
}

export function ResumenPedido({ detalle }: { detalle: DetallePedido }) {
  const { pedido, afiliado, items } = detalle;
  const totalSur = totalRecuperableSur(items);
  const dc = diasHastaCompra(pedido);
  const dd = diasHastaDispensa(pedido);
  const soloLectura = esPedidoSoloLectura({ estado: pedido.estado, importado: pedido.importado });
  const rutaPedido = `/coberturas/pedidos/${pedido.id}`;
  const repartida = pedido.adjudicacionRepartida;
  const cotizacionDe = new Map(detalle.cotizaciones.map((c) => [c.id, c]));
  const drogueriaDeItem = (cotizacionId: number | null) =>
    cotizacionId === null ? undefined : cotizacionDe.get(cotizacionId)?.drogueriaNombre;
  const nombres = nombresRepartidos(items.flatMap((it) => drogueriaDeItem(it.cotizacionAdjudicadaId) ?? []));

  return (
    <>
      <section aria-labelledby="ped-datos" className="panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="ped-datos" className="subtitulo">
            {TEXTOS_PEDIDOS.resumenPedido}
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <BotonObservacionesPedido
              pedidoId={pedido.id}
              numeroPedido={pedido.numero}
              observacionesIniciales={pedido.observaciones}
              soloLectura={soloLectura}
            />
            <Link
              href={`/coberturas/afiliados/${afiliado.id}/editar?volver=${encodeURIComponent(rutaPedido)}`}
              className="boton-sec chico"
            >
              {TEXTOS_PEDIDOS.editarAfiliado}
            </Link>
            <Link href={`/coberturas/afiliados/${afiliado.id}`} className="boton-sec chico">
              {TEXTOS_PEDIDOS.verFichaAfiliado}
            </Link>
          </div>
        </div>

        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Dato etiqueta={TEXTOS_PEDIDOS.columnaAfiliado}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{afiliado.nombre}</span>
              <EtiquetaEstado estado={afiliado.cronicidadEstado} />
            </div>
            <span className="mt-0.5 block text-xs text-gris">
              {afiliado.dni === null ? TEXTOS.dniOculto : `DNI ${formatoDni(afiliado.dni)}`}
              {textoEnteEntidad(afiliado.ente, afiliado.entidad) ? ` · ${textoEnteEntidad(afiliado.ente, afiliado.entidad)}` : ""}
            </span>
          </Dato>
          <Dato etiqueta={TEXTOS_PEDIDOS.campoCircuito}>{NOMBRE_CIRCUITO[pedido.circuito]}</Dato>
          <Dato etiqueta={TEXTOS_PEDIDOS.campoFechaRecepcion}>{fechaCorta(pedido.fechaRecepcion)}</Dato>
          <Dato etiqueta="Pedido a droguerías">
            {pedido.fechaPedidoDroguerias ? fechaCorta(pedido.fechaPedidoDroguerias) : ""}
          </Dato>
          <Dato etiqueta="Fecha presupuestos">
            {pedido.fechaPresupuestos ? fechaCorta(pedido.fechaPresupuestos) : ""}
          </Dato>
          <Dato etiqueta="Autorización / compra">
            {pedido.fechaAutorizacion
              ? `${fechaCorta(pedido.fechaAutorizacion)}${dc !== null ? ` (${TEXTOS_PEDIDOS.kpiDias(dc)})` : ""}`
              : ""}
          </Dato>
          <Dato etiqueta="Dispensa">
            {pedido.fechaDispensa
              ? `${fechaCorta(pedido.fechaDispensa)}${dd !== null ? ` (${TEXTOS_PEDIDOS.kpiDias(dd)})` : ""}`
              : ""}
          </Dato>
          <Dato etiqueta="Situación SSS">{pedido.situacionSss}</Dato>
          <Dato etiqueta="Autorizado por">{pedido.autorizadoPorTexto}</Dato>
          {pedido.coberturaAuditoria && (
            <Dato etiqueta={TEXTOS_PEDIDOS.campoCoberturaAuditoria}>{pedido.coberturaAuditoria}</Dato>
          )}
          <Dato etiqueta="Lugar de entrega">{pedido.lugarEntrega}</Dato>
          <Dato etiqueta="Precio guía">{pedido.precioGuia !== null ? formatoMoneda(pedido.precioGuia) : ""}</Dato>
          <Dato etiqueta="Mis Validaciones">
            {pedido.precioMisValidaciones !== null ? formatoMoneda(pedido.precioMisValidaciones) : ""}
          </Dato>
          <Dato etiqueta={TEXTOS_PEDIDOS.columnaAdjudicacion}>
            {pedido.acuerdoMedico
              ? `${TEXTOS_PEDIDOS.acuerdoMedico} · ${formatoMoneda(pedido.montoAdjudicado)}`
              : repartida
                ? `${TEXTOS_PEDIDOS.repartida}: ${nombres} · ${formatoMoneda(pedido.montoAdjudicado)}`
                : pedido.drogueriaAdjudicada
                ? `${pedido.drogueriaAdjudicada} · ${formatoMoneda(pedido.montoAdjudicado)}`
                : ""}
          </Dato>
          <Dato etiqueta={TEXTOS_PEDIDOS.columnaSur}>
            <div className="flex flex-wrap items-center gap-2">
              <EtiquetaSur estado={pedido.surEstado} />
              {totalSur > 0 && <span className="font-semibold">{formatoMoneda(totalSur)}</span>}
            </div>
          </Dato>
          <Dato etiqueta="Control administrativo">
            {[
              pedido.informadoCoberturas ? TEXTOS_PEDIDOS.informadoCoberturasLabel : null,
              pedido.facturaRecibida ? TEXTOS_PEDIDOS.facturaRecibidaLabel : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Dato>
        </dl>

        {pedido.exigeMarca && <p className="aviso aviso-atencion">{TEXTOS_PEDIDOS.exigeMarca}</p>}
        {pedido.motivoEleccion && (
          <p className="text-sm text-tinta [overflow-wrap:anywhere]">
            <span className="font-semibold text-gris">
              {pedido.acuerdoMedico ? TEXTOS_PEDIDOS.detalleAcuerdoLabel : TEXTOS_PEDIDOS.motivoEleccionLabel}:{" "}
            </span>
            {pedido.motivoEleccion}
          </p>
        )}
        {pedido.observaciones && (
          <p className="whitespace-pre-line text-sm text-tinta [overflow-wrap:anywhere]">
            <span className="font-semibold text-gris">Observaciones: </span>
            {pedido.observaciones}
          </p>
        )}
      </section>

      <section aria-labelledby="ped-items" className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ped-items" className="subtitulo">
            {TEXTOS_PEDIDOS.itemsPedido} ({items.length})
          </h3>
          {totalSur > 0 && (
            <span className="text-sm font-semibold text-oscuro">Total SUR: {formatoMoneda(totalSur)}</span>
          )}
        </div>
        <div className="tabla-contenedor">
          <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
            <thead>
              <tr>
                <th scope="col">Medicación / insumo</th>
                <th scope="col">Cantidad</th>
                <th scope="col">Autorizada</th>
                <th scope="col">Laboratorio</th>
                <th scope="col">Recupero SUR</th>
                {repartida && <th scope="col">{TEXTOS_PEDIDOS.columnaReparto}</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="align-top">
                  <th scope="row" className="font-semibold [overflow-wrap:anywhere]">
                    {it.descripcion}
                    {it.drogaNombre && <span className="block text-xs font-normal text-gris">{it.drogaNombre}</span>}
                    {textoEnvase(it.envaseCantidad, it.envaseUnidad, it.concentracionValor, it.concentracionUnidad) && (
                      <span className="block text-xs font-normal text-gris">
                        Envase: {textoEnvase(it.envaseCantidad, it.envaseUnidad, it.concentracionValor, it.concentracionUnidad)}
                      </span>
                    )}
                    {it.control.estado !== null && (
                      <div className="mt-2 space-y-1 font-normal">
                        <EtiquetaControl control={it.control} guardado />
                        {it.controlHoy && estaAutorizadaHoy(it.control, it.controlHoy) && <AvisoAutorizadaHoy />}
                      </div>
                    )}
                  </th>
                  <td className="[overflow-wrap:anywhere]">{it.cantidadTexto ?? formatoNumeroAR(it.cantidad)}</td>
                  <td className="whitespace-nowrap">
                    {it.cantidadAutorizada !== null ? formatoNumeroAR(it.cantidadAutorizada) : TEXTOS.dniOculto}
                  </td>
                  <td>{it.laboratorio ?? <span className="text-gris">{TEXTOS.dniOculto}</span>}</td>
                  <td className="whitespace-nowrap">
                    {it.aplicaSur
                      ? it.montoSur !== null
                        ? `${TEXTOS_PEDIDOS.siAplicaSur} · ${formatoMoneda(it.montoSur)}`
                        : TEXTOS_PEDIDOS.siAplicaSur
                      : TEXTOS_PEDIDOS.noAplicaSur}
                  </td>
                  {repartida && (
                    <td className="[overflow-wrap:anywhere]">
                      {drogueriaDeItem(it.cotizacionAdjudicadaId)}
                      <span className="block whitespace-nowrap font-semibold">{formatoMoneda(it.importeAdjudicado)}</span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
