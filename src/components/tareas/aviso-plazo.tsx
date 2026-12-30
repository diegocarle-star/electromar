import type { Tarea } from "@/lib/tareas";
import { TEXTOS } from "@/lib/tareas/textos";
import { estaBloqueadaPorPlazo, estaHabilitada, fechaHoraLargaAR } from "@/lib/tareas/tiempo";

// Para quien tiene la tarea: si venció y nadie la habilitó, qué hacer (en rojo,
// en lugar de los botones); si se la habilitaron, hasta cuándo tiene.
// Nada si la tarea está a tiempo.
export function AvisoPlazo({ tarea, ahora }: { tarea: Tarea; ahora: Date }) {
  if (estaBloqueadaPorPlazo(tarea, ahora)) {
    return (
      <p role="status" className="aviso aviso-error font-semibold">
        {TEXTOS.explicacionPlazo}
      </p>
    );
  }
  if (estaHabilitada(tarea, ahora) && tarea.habilitadaHasta) {
    return <p className="aviso aviso-atencion">{TEXTOS.explicacionHabilitada(fechaHoraLargaAR(tarea.habilitadaHasta))}</p>;
  }
  return null;
}
