"use client";

import { cancelarMiPermiso } from "@/app/(portal)/mi-jornada/inasistencias/permiso/acciones";
import { CancelarMiAviso } from "@/components/inasistencias/acciones-empleado";
import { TEXTOS_PERMISOS as T } from "@/lib/permisos-horas/textos";

// "Cancelar el permiso": la misma confirmación que la de los avisos. Si se ve o
// no lo decide la página con puedeCancelarElDueno (P10).
export function CancelarMiPermiso({ id }: { id: number }) {
  return (
    <CancelarMiAviso
      id={id}
      cancelarAccion={cancelarMiPermiso}
      textos={{ cancelarAviso: T.cancelar, confirmarCancelar: T.confirmarCancelar, siCancelar: T.siCancelar }}
      idTitulo="perm-titulo"
    />
  );
}
