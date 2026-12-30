"use client";

import { agregarComprobanteAdmin } from "@/app/(portal)/admin/inasistencias/permiso/acciones";
import { agregarComprobante } from "@/app/(portal)/mi-jornada/inasistencias/permiso/acciones";
import { SubirCertificado } from "@/components/inasistencias/subir-certificado";
import { TEXTOS_INASISTENCIAS as TI } from "@/lib/inasistencias/textos";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";

// La subida de certificados, con las acciones y los textos de los permisos.
export function SubirComprobante({
  id,
  quienSubeId,
  comoAdmin,
  etiqueta = T.agregarComprobante,
  colapsable = false,
}: {
  id: number;
  quienSubeId: string;
  comoAdmin: boolean;
  etiqueta?: string;
  colapsable?: boolean;
}) {
  return (
    <SubirCertificado
      id={id}
      quienSubeId={quienSubeId}
      comoAdmin={comoAdmin}
      etiqueta={etiqueta}
      colapsable={colapsable}
      agregar={comoAdmin ? agregarComprobanteAdmin : agregarComprobante}
      textos={{ mostrar: T.mostrarComprobante, subir: T.subirComprobante, ayuda: TI.archivosAyuda }}
    />
  );
}
