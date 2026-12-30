import Link from "next/link";
import { CancelarFormulario } from "@/components/coberturas/formularios/cancelar-formulario";
import { HistorialFormularios } from "@/components/coberturas/formularios/historial-formularios";
import { EtiquetaEstado } from "@/components/coberturas/etiqueta-estado";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import { accionCarga, armarHistorial, solicitudPendiente, type FormularioConFecha, type SolicitudFicha } from "@/lib/coberturas/formularios/ficha";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";
import { TEXTOS, type EstadoCronicidad } from "@/lib/coberturas/textos";

// La sección "Formulario de cronicidad" de la ficha: el estado actual, el
// formulario que espera al médico (con Cancelar), el botón para cargar o
// renovar y el historial.
export function SeccionFormulario({
  afiliadoId,
  activo,
  estado,
  detalleVencimiento,
  vigenteHasta,
  solicitudes,
  formularios,
}: {
  afiliadoId: number;
  activo: boolean;
  estado: EstadoCronicidad;
  detalleVencimiento: string;
  vigenteHasta: string | null;
  solicitudes: readonly SolicitudFicha[];
  formularios: readonly FormularioConFecha[];
}) {
  const pendiente = solicitudPendiente(solicitudes);
  const accion = accionCarga({ activo, hayPendiente: pendiente !== null, estado });
  const entradas = armarHistorial(solicitudes, formularios);
  return (
    <section aria-labelledby="cob-formulario" className="panel space-y-4">
      <h3 id="cob-formulario" className="subtitulo">
        {T.titulo}
      </h3>
      <div className="flex flex-wrap items-center gap-3">
        <EtiquetaEstado estado={estado} />
        <span className="text-sm text-gris">{detalleVencimiento}</span>
      </div>
      {estado === "sin_dato" && <p className="aviso aviso-atencion max-w-[62ch]">{TEXTOS.sinDatoAviso}</p>}
      {pendiente && (
        <div className="aviso aviso-atencion space-y-2">
          <p className="font-semibold">{T.pendienteTitulo}</p>
          <p>{T.pendienteDetalle(pendiente.cargadoPor, formatoFechaHoraAR(pendiente.cargadoEn))}</p>
          {vigenteHasta && <p>{T.sigueVigente(vigenteHasta)}</p>}
          <CancelarFormulario solicitudId={pendiente.id} />
        </div>
      )}
      <div className="space-y-2">
        {accion.puede ? (
          <Link href={`/coberturas/afiliados/${afiliadoId}/formulario`} className="boton">
            {accion.etiqueta}
          </Link>
        ) : (
          <>
            <button type="button" className="boton" disabled aria-describedby="cob-formulario-motivo">
              {accion.etiqueta}
            </button>
            <p id="cob-formulario-motivo" className="text-sm text-gris">
              {accion.motivoBloqueo}
            </p>
          </>
        )}
      </div>
      <HistorialFormularios entradas={entradas} afiliadoId={afiliadoId} puedeCargar={accion.puede} />
    </section>
  );
}
