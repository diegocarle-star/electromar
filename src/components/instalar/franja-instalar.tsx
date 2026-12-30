"use client";

import { useSyncExternalStore } from "react";
import { CLAVE_POSPONER, DIAS_POSPONER, TEXTOS } from "@/lib/instalar/textos";
import { BotonInstalar } from "./boton-instalar";
import { useInstalacion } from "./usar-instalacion";

const MS_POR_DIA = 24 * 60 * 60 * 1000;

// Todo acceso a localStorage va en try/catch: en modo privado estricto o con
// el almacenamiento bloqueado lanza error. Sin él, la franja simplemente
// vuelve a aparecer (no es grave).
function leerPosponerHasta(): number {
  try {
    return Number(localStorage.getItem(CLAVE_POSPONER)) || 0;
  } catch {
    return 0;
  }
}

function guardarPosponerHasta(hasta: number) {
  try {
    localStorage.setItem(CLAVE_POSPONER, String(hasta));
  } catch {
    // Sin almacenamiento no se puede recordar: la franja se oculta hasta recargar.
  }
}

// localStorage no avisa los cambios de la misma pestaña: usamos un aviso propio.
const suscriptos = new Set<() => void>();
function suscribir(avisar: () => void) {
  suscriptos.add(avisar);
  return () => {
    suscriptos.delete(avisar);
  };
}

// Si no se puede guardar, igual se oculta durante esta visita.
let ocultaEnEstaVisita = false;

function estaPospuesta(): boolean {
  return ocultaEnEstaVisita || leerPosponerHasta() > Date.now();
}

// Franja discreta al principio del inicio que invita a instalar el portal.
export function FranjaInstalar() {
  const { como, montado } = useInstalacion();
  const pospuesta = useSyncExternalStore(suscribir, estaPospuesta, () => true);

  if (!montado || como === "nada" || pospuesta) return null;

  function ahoraNo() {
    ocultaEnEstaVisita = true;
    guardarPosponerHasta(Date.now() + DIAS_POSPONER * MS_POR_DIA);
    suscriptos.forEach((avisar) => avisar());
  }

  return (
    <aside
      aria-labelledby="franja-instalar-titulo"
      className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[var(--radius-medio)] border border-borde-atencion bg-rosa-suave px-4 py-3"
    >
      <div className="min-w-[14rem] flex-1">
        <p id="franja-instalar-titulo" className="text-[15px] font-semibold text-oscuro">
          {TEXTOS.franjaTitulo}
        </p>
        <p className="mt-0.5 text-sm text-gris">{TEXTOS.franjaBajada}</p>
      </div>
      <div className="flex items-center gap-2">
        <BotonInstalar />
        <button type="button" className="boton-sec" aria-label={TEXTOS.ahoraNoAria} onClick={ahoraNo}>
          {TEXTOS.ahoraNo}
        </button>
      </div>
    </aside>
  );
}
