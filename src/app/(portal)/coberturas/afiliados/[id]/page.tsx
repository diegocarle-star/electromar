import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirCoberturas } from "@/lib/auth";
import { getCatalogos, getFicha, type Catalogos, type Ficha } from "@/lib/coberturas";
import { diasRestantes, estadoCronicidad, vencimientoFormulario } from "@/lib/coberturas/cronicidad";
import { fechaCorta, formatoCuil, formatoDni } from "@/lib/coberturas/formato";
import { formularioVigente, textoVencimiento } from "@/lib/coberturas/padron";
import { NOMBRE_CIRCUITO, NOMBRE_CONDICION, NOMBRE_PROGRAMA, TEXTOS } from "@/lib/coberturas/textos";
import { separarMedicacion, type SolicitudFicha } from "@/lib/coberturas/formularios/ficha";
import { TEXTOS_FORMULARIO } from "@/lib/coberturas/formularios/ficha-textos";
import { getHistorialMedicacion, getSolicitudesAfiliado, type LineaHistorialMedicacion } from "@/lib/coberturas/formularios-lectura";
import { hoyAR } from "@/lib/novedades/fechas";
import { SeccionFormulario } from "@/components/coberturas/formularios/seccion-formulario";
import { SeccionMedicacion } from "@/components/coberturas/formularios/seccion-medicacion";
import { EtiquetaPedido, EtiquetaSur } from "@/components/coberturas/pedidos/etiqueta-pedido";
import { getUltimosPedidosAfiliado, type ResumenPedidoAfiliado } from "@/lib/coberturas-pedidos";
import { TEXTOS_PEDIDOS } from "@/lib/coberturas/pedidos-textos";
import { formatoMoneda } from "@/lib/coberturas/pedidos-vista";

// El título de la pestaña NO lleva el nombre del afiliado (datos de salud).
export const metadata: Metadata = { title: "Ficha del afiliado" };

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-semibold text-gris">{etiqueta}</dt>
      <dd className="text-tinta [overflow-wrap:anywhere]">{children || <span className="text-gris">{TEXTOS.sinCargar}</span>}</dd>
    </div>
  );
}

// La ficha es el único lugar donde se ve el nombre real de un afiliado
// confidencial.
export default async function FichaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enviado?: string }>;
}) {
  await exigirCoberturas();
  const [{ id: texto }, { enviado }] = await Promise.all([params, searchParams]);
  if (!/^[1-9]\d{0,15}$/.test(texto)) notFound();

  let ficha: Ficha | null = null;
  let catalogos: Catalogos | null = null;
  let ultimosPedidos: ResumenPedidoAfiliado[] = [];
  let solicitudes: SolicitudFicha[] = [];
  let historialMedicacion: LineaHistorialMedicacion[] = [];
  try {
    [ficha, catalogos, ultimosPedidos, solicitudes, historialMedicacion] = await Promise.all([
      getFicha(Number(texto)),
      getCatalogos(),
      getUltimosPedidosAfiliado(Number(texto)),
      getSolicitudesAfiliado(Number(texto)),
      getHistorialMedicacion(Number(texto)),
    ]);
  } catch (e) {
    console.error("ficha:", e instanceof Error ? e.message : "error");
    return (
      <p role="alert" className="aviso aviso-error max-w-3xl">
        {TEXTOS.errorCarga}
      </p>
    );
  }
  if (!ficha) notFound();

  const hoy = hoyAR();
  const vigente = formularioVigente(ficha.formularios);
  const fechaVigente = vigente?.fecha ?? null;
  const estado = estadoCronicidad(fechaVigente, hoy, ficha.formularioSinFecha);
  const detalle = textoVencimiento({
    estado,
    diasRestantes: diasRestantes(fechaVigente, hoy),
    vence: fechaVigente ? vencimientoFormulario(fechaVigente) : null,
  });
  const vence = fechaVigente ? vencimientoFormulario(fechaVigente) : null;
  const { autorizadas, delArea } = separarMedicacion(ficha.medicacion, solicitudes);
  const drogasActivas = catalogos.drogas
    .filter((d) => d.activo || ficha.medicacion.some((m) => m.drogaId === d.id))
    .map((d) => ({ id: d.id, texto: d.presentacion ? `${d.nombre} (${d.presentacion})` : d.nombre }));

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/coberturas" className="text-sm font-semibold text-bordo underline-offset-4 hover:underline">
          ← {TEXTOS.volverAlPadron}
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <h2 className="titulo">{ficha.apellidoNombre}</h2>
          <Link href={`/coberturas/afiliados/${ficha.id}/editar`} className="boton-sec">
            {TEXTOS.editarDatos}
          </Link>
        </div>
        {/* Arriba de todo: al volver de la carga, abajo no se veía. */}
        {enviado === "1" && (
          <p role="status" className="aviso aviso-ok mt-3">
            {TEXTOS_FORMULARIO.enviado}
          </p>
        )}
        <p className="aviso aviso-atencion mt-3">{TEXTOS.privacidad}</p>
        {ficha.esConfidencial && <p className="aviso mt-3">{TEXTOS.confidencialAviso}</p>}
      </div>

      <section aria-labelledby="cob-datos" className="panel">
        <h3 id="cob-datos" className="subtitulo mb-4">
          {TEXTOS.fichaDatos}
        </h3>
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <Dato etiqueta={TEXTOS.campoDni}>{formatoDni(ficha.dni)}</Dato>
          <Dato etiqueta={TEXTOS.campoCuil}>{ficha.cuil ? formatoCuil(ficha.cuil) : ""}</Dato>
          <Dato etiqueta={TEXTOS.campoCuilTitular}>{ficha.cuilTitular ? formatoCuil(ficha.cuilTitular) : ""}</Dato>
          <Dato etiqueta={TEXTOS.campoCondicion}>{ficha.condicion ? NOMBRE_CONDICION[ficha.condicion] : ""}</Dato>
          <Dato etiqueta={TEXTOS.campoEnte}>{ficha.ente}</Dato>
          <Dato etiqueta={TEXTOS.campoEntidad}>{ficha.entidad}</Dato>
          <Dato etiqueta={TEXTOS.campoPlan}>{ficha.plan}</Dato>
          <Dato etiqueta={TEXTOS.campoProvincia}>{ficha.provincia}</Dato>
          <Dato etiqueta={TEXTOS.campoLocalidad}>{ficha.localidad}</Dato>
          <Dato etiqueta={TEXTOS.campoCircuito}>{NOMBRE_CIRCUITO[ficha.circuito]}</Dato>
          <Dato etiqueta={TEXTOS.campoLugarRetiro}>{ficha.lugarRetiro}</Dato>
          <Dato etiqueta={TEXTOS.campoEstado}>{ficha.activo ? TEXTOS.afiliadoActivo : TEXTOS.afiliadoDeBaja}</Dato>
          {ficha.esConfidencial && <Dato etiqueta={TEXTOS.codigoConfidencial}>{ficha.codigoConfidencial}</Dato>}
        </dl>
        {ficha.notas && (
          <div className="mt-4 text-sm">
            <h4 className="font-semibold text-gris">{TEXTOS.campoNotas}</h4>
            <p className="whitespace-pre-line text-tinta [overflow-wrap:anywhere]">{ficha.notas}</p>
          </div>
        )}
      </section>

      <section aria-labelledby="cob-programas" className="panel">
        <h3 id="cob-programas" className="subtitulo mb-3">
          {TEXTOS.fichaProgramas}
        </h3>
        {ficha.programas.length === 0 ? (
          <p className="text-sm text-gris">{TEXTOS.sinProgramas}</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {ficha.programas.map((p) => (
              <li key={p.programa}>
                <span className="font-semibold">{NOMBRE_PROGRAMA[p.programa]}</span>
                {p.porcentaje !== null && <span className="text-gris"> · {p.porcentaje} %</span>}
                {p.diagnostico && <span className="text-gris"> · {p.diagnostico}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <SeccionFormulario
        afiliadoId={ficha.id}
        activo={ficha.activo}
        estado={estado}
        detalleVencimiento={detalle}
        vigenteHasta={estado === "vigente" || estado === "por_vencer" ? vence : null}
        solicitudes={solicitudes}
        formularios={ficha.formularios}
      />

      <SeccionMedicacion
        afiliadoId={ficha.id}
        autorizadas={autorizadas}
        delArea={delArea}
        drogas={drogasActivas}
        historial={historialMedicacion}
      />

      <section aria-labelledby="cob-pedidos" className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="cob-pedidos" className="subtitulo">
            {TEXTOS_PEDIDOS.ultimosPedidos}
          </h3>
          <div className="flex flex-wrap gap-2">
            <Link href={`/coberturas/pedidos/nuevo?afiliado=${ficha.id}`} className="boton-sec chico">
              {TEXTOS_PEDIDOS.nuevoPedido}
            </Link>
            <Link href="/coberturas/pedidos" className="enlace-accion text-sm font-semibold text-bordo underline-offset-4 hover:underline">
              {TEXTOS_PEDIDOS.verTodosPedidos}
            </Link>
          </div>
        </div>
        {ultimosPedidos.length === 0 ? (
          <p className="text-sm text-gris">{TEXTOS_PEDIDOS.sinPedidosAfiliado}</p>
        ) : (
          <ul className="divide-y divide-linea-suave text-sm">
            {ultimosPedidos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/coberturas/pedidos/${p.id}`} className="font-semibold text-bordo underline-offset-4 hover:underline">
                      #{p.numero}
                    </Link>
                    <EtiquetaPedido estado={p.estado} />
                    <EtiquetaSur estado={p.surEstado} />
                  </div>
                  <p className="text-tinta [overflow-wrap:anywhere]">{p.resumenItems}</p>
                </div>
                <div className="text-right text-xs text-gris">
                  <span className="block">Recepción: {fechaCorta(p.fechaRecepcion)}</span>
                  {p.fechaDispensa && <span className="block">Dispensa: {fechaCorta(p.fechaDispensa)}</span>}
                  {p.montoAdjudicado !== null && <span className="block font-semibold text-oscuro">{formatoMoneda(p.montoAdjudicado)}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
