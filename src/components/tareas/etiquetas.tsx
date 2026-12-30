import type { Tarea } from "@/lib/tareas";
import { situacion, type Situacion } from "@/lib/tareas/registro";
import { NOMBRE_ESTADO, TEXTOS } from "@/lib/tareas/textos";
import { estaHabilitada, faltaParaLimite, fechaHoraAR, formatoDuracion, retraso, type TiemposTarea } from "@/lib/tareas/tiempo";
import { Icono } from "@/components/marco/icono";

// Etiquetas de estado de una tarea, con los tintes de estado de DESIGN.md:
// rojo (con candado) para bloqueada por plazo, rosa (atención) para "por vencer"
// y habilitada, verde para completada y neutro para el resto. Cada par
// texto/fondo es uno de los ya validados.
const BASE = "inline-flex items-center gap-1 rounded-chico border px-2 py-0.5 text-sm font-semibold whitespace-nowrap";
const ROJO = "border-borde-error bg-tinte-rojo text-error";
const ATENCION = "border-borde-atencion bg-rosa-suave text-bordo";
const OK = "border-borde-ok bg-tinte-ok text-ok";
const NEUTRO = "border-linea bg-papel text-gris";

function Etiqueta({ clase, children }: { clase: string; children: React.ReactNode }) {
  return <span className={`${BASE} ${clase}`}>{children}</span>;
}

// Una o dos etiquetas: una en espera que además venció muestra las dos (así
// quien habilita ve que estaba esperando a alguien).
export function EtiquetasTarea({ tarea, ahora }: { tarea: TiemposTarea; ahora: Date }) {
  const s = situacion(tarea, ahora);
  const habilitada = estaHabilitada(tarea, ahora);
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      {s === "bloqueada_plazo" && (
        <Etiqueta clase={ROJO}>
          <Icono nombre="candado" className="h-3.5 w-3.5" />
          {TEXTOS.bloqueadaPlazo}
        </Etiqueta>
      )}
      {s === "por_vencer" && <Etiqueta clase={ATENCION}>{TEXTOS.venceEn(formatoDuracion(faltaParaLimite(tarea, ahora)))}</Etiqueta>}
      {habilitada && tarea.habilitadaHasta && (
        <Etiqueta clase={ATENCION}>
          {TEXTOS.habilitada}
          {s !== "por_vencer" && ` · ${TEXTOS.nuevaFechaCorta(fechaHoraAR(tarea.habilitadaHasta))}`}
        </Etiqueta>
      )}
      {tarea.estado === "bloqueada" && <Etiqueta clase="border-linea bg-superficie-2 text-oscuro">{NOMBRE_ESTADO.bloqueada}</Etiqueta>}
      {s === "pendiente" && <Etiqueta clase="border-linea bg-superficie text-gris">{NOMBRE_ESTADO.pendiente}</Etiqueta>}
      {(s === "completada" || s === "completada_tarde") && <Etiqueta clase={OK}>{NOMBRE_ESTADO.completada}</Etiqueta>}
      {s === "anulada" && <Etiqueta clase={NEUTRO}>{NOMBRE_ESTADO.anulada}</Etiqueta>}
    </span>
  );
}

// "Con 2 h 10 min de retraso" o "A tiempo" (solo completadas). El retraso es
// siempre contra la fecha original, aunque la hayan habilitado.
export function textoRetraso(tarea: Tarea): string | null {
  const r = retraso(tarea);
  if (r === null) return null;
  return r > 0 ? TEXTOS.conRetraso(formatoDuracion(r)) : TEXTOS.aTiempo;
}

// Tinte de la fila entera en las listas: rojo si está bloqueada por plazo,
// rosa si está por vencer.
export function tinteFila(s: Situacion): string {
  if (s === "bloqueada_plazo") return "bg-tinte-rojo";
  if (s === "por_vencer") return "bg-rosa-suave";
  return "";
}
