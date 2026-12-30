import Link from "next/link";
import { ArchivosFormulario } from "@/components/coberturas/formularios/archivos-formulario";
import { EtiquetaSolicitud } from "@/components/coberturas/formularios/etiqueta-solicitud";
import { ListaMedicamentos } from "@/components/coberturas/formularios/lista-medicamentos";
import { fechaCorta } from "@/lib/coberturas/formato";
import { TEXTOS_FORMULARIO as T } from "@/lib/coberturas/formularios/ficha-textos";
import type { EntradaHistorial, SolicitudFicha } from "@/lib/coberturas/formularios/ficha";
import { formatoFechaHoraAR } from "@/lib/coberturas/pedidos-vista";

// Quién hizo qué y cuándo, según cómo terminó la solicitud.
function quienYCuando(s: SolicitudFicha): string[] {
  const lineas = [T.cargadoPor(s.cargadoPor, formatoFechaHoraAR(s.cargadoEn))];
  if (s.estado === "autorizado" && s.decididoPor && s.decididoEn) lineas.push(T.autorizadoPor(s.decididoPor, formatoFechaHoraAR(s.decididoEn)));
  if (s.estado === "rechazado" && s.decididoPor && s.decididoEn) lineas.push(T.rechazadoPor(s.decididoPor, formatoFechaHoraAR(s.decididoEn)));
  if (s.estado === "cancelado" && s.canceladoPor && s.canceladoEn) lineas.push(T.canceladoPor(s.canceladoPor, formatoFechaHoraAR(s.canceladoEn)));
  return lineas;
}

function Solicitud({ solicitud: s, fecha, afiliadoId, puedeCorregir }: { solicitud: SolicitudFicha; fecha: string | null; afiliadoId: number; puedeCorregir: boolean }) {
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <EtiquetaSolicitud estado={s.estado} />
        {fecha && <span className="font-semibold">{T.vigenteDesde(fecha)}</span>}
      </div>
      <div className="space-y-0.5 text-sm text-gris">
        {quienYCuando(s).map((linea) => (
          <p key={linea}>{linea}</p>
        ))}
      </div>
      {s.motivoRechazo && (
        <p className="text-sm [overflow-wrap:anywhere]">
          <span className="font-semibold">{T.motivo}:</span> {s.motivoRechazo}
        </p>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-bordo">{T.verMedicamentos(s.medicamentos.length)}</summary>
        <div className="mt-2 space-y-3">
          <ListaMedicamentos medicamentos={s.medicamentos} />
          <ArchivosFormulario archivos={s.archivos} />
        </div>
      </details>
      {s.estado === "rechazado" && puedeCorregir && (
        <Link href={`/coberturas/afiliados/${afiliadoId}/formulario?corregir=${s.id}`} className="boton-sec chico">
          {T.corregir}
        </Link>
      )}
    </li>
  );
}

// Las solicitudes y, marcados como anteriores al circuito, los formularios que
// solo tienen fecha. "Corregir" aparece solo en el rechazado más reciente, y
// solo si hoy se puede cargar uno.
export function HistorialFormularios({ entradas, afiliadoId, puedeCargar }: { entradas: readonly EntradaHistorial[]; afiliadoId: number; puedeCargar: boolean }) {
  const ultimoRechazado = entradas.find((e) => e.tipo === "solicitud" && e.solicitud.estado === "rechazado")?.clave;
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold">{T.historial}</h4>
      {entradas.length === 0 ? (
        <p className="text-sm text-gris">{T.sinHistorial}</p>
      ) : (
        <ul className="divide-y divide-linea-suave text-sm">
          {entradas.map((e) =>
            e.tipo === "solicitud" ? (
              <Solicitud key={e.clave} solicitud={e.solicitud} fecha={e.fecha} afiliadoId={afiliadoId} puedeCorregir={puedeCargar && e.clave === ultimoRechazado} />
            ) : (
              <li key={e.clave} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="font-semibold">{fechaCorta(e.formulario.fecha)}</span>
                <span className="text-gris">{T.anteriorAlCircuito}</span>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
