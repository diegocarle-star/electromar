// Las filas de permisos en "Notificaciones del día": función pura, sin motivos,
// nombres ni horario.
import { clavePermisoHoras } from "../novedades/avisos";
import { fechaVisible } from "../presencia/formato";
import type { AvisosPermisos } from "./avisos";
import { TEXTOS_PERMISOS } from "./textos";

export type FilaCampanaPermiso = {
  id: string;
  titulo: string;
  detalle: string;
  href: string;
  tono?: "atencion";
  clave?: string; // sin clave, la fila sigue hasta que se resuelve
};

export function filasCampanaPermisos({ pendientesAdmin, propios }: AvisosPermisos): FilaCampanaPermiso[] {
  const C = TEXTOS_PERMISOS.campana;
  const porResolver: FilaCampanaPermiso = {
    id: "permisos-por-resolver",
    titulo: C.porResolver(pendientesAdmin),
    detalle: C.irAInasistencias,
    href: "/admin/inasistencias",
    tono: "atencion",
  };
  const mias = propios.map((a): FilaCampanaPermiso => ({
    id: `permiso-${a.id}-${a.tipo}`,
    titulo: C[a.tipo],
    detalle: `${fechaVisible(a.fecha)} · ${C.verPermiso}`,
    href: `/mi-jornada/inasistencias/permiso/${a.id}`,
    tono: a.tipo === "aprobado" ? undefined : "atencion",
    clave: clavePermisoHoras(a.id, a.tipo, a.instante),
  }));
  return pendientesAdmin > 0 ? [porResolver, ...mias] : mias;
}
