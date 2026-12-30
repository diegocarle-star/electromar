"use client";

import { cancelarVacaciones, resolverVacaciones } from "@/app/(portal)/admin/vacaciones/acciones";
import { cancelarMisVacaciones } from "@/app/(portal)/mi-jornada/vacaciones/acciones";
import { exitoConAviso } from "@/lib/vacaciones/pantalla";
import { TEXTOS_VACACIONES as T } from "@/lib/vacaciones/textos";
import { AccionPedido } from "./accion-pedido";

const PELIGRO = "boton-sec min-h-11 text-error";

export function CancelarMiPedido({ id }: { id: number }) {
  return (
    <AccionPedido
      id={id}
      confirmable={{
        boton: T.cancelarPedido,
        claseBoton: PELIGRO,
        pregunta: T.confirmarCancelarMio,
        confirmar: T.siCancelar,
        motivo: "no",
        accion: () => cancelarMisVacaciones(id),
        exito: T.cancelado,
      }}
    />
  );
}

// Un administrador sobre un pedido ajeno: siempre con motivo.
export function CancelarDeOtro({ id, persona }: { id: number; persona: string | null }) {
  return (
    <AccionPedido
      id={id}
      persona={persona}
      confirmable={{
        boton: T.cancelarVacaciones,
        claseBoton: PELIGRO,
        pregunta: T.confirmarCancelar,
        confirmar: T.siCancelar,
        motivo: "obligatorio",
        accion: (motivo) => cancelarVacaciones(id, motivo),
        exito: T.cancelado,
      }}
    />
  );
}

export function ResolverPedido({ id, persona, sinIngreso }: { id: number; persona: string | null; sinIngreso: boolean }) {
  return (
    <AccionPedido
      id={id}
      persona={persona}
      directa={{ boton: T.aprobar, accion: () => resolverVacaciones(id, "aprobada"), exito: exitoConAviso(T.aprobado, sinIngreso) }}
      confirmable={{
        boton: T.rechazar,
        claseBoton: "boton-sec min-h-11",
        pregunta: T.confirmarRechazar,
        confirmar: T.siRechazar,
        motivo: "opcional",
        accion: (motivo) => resolverVacaciones(id, "rechazada", motivo),
        exito: T.rechazado,
      }}
    />
  );
}
