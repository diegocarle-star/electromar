"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { controlarItemsPedido } from "@/app/(portal)/coberturas/pedidos/control-acciones";
import { hayQueControlar, resumirControl, SIN_CONTROL, type ControlItem, type ItemParaControl, type ResumenControl } from "@/lib/coberturas/control-droga";
import { esUnidadConcentracion, esUnidadDosis, parsearDecimalDosis } from "@/lib/coberturas/dosis";

const ESPERA_MS = 500;

type ItemBorrador = {
  clave: string;
  drogaId: string;
  descripcion: string;
  cantidad?: string;
  envaseCantidad?: string;
  envaseUnidad?: string;
  concentracionValor?: string;
  concentracionUnidad?: string;
};
type Respuesta = { huella: string; control: ControlItem };

const huellaDe = (i: ItemBorrador) =>
  `${i.drogaId}|${i.descripcion}|${i.cantidad ?? ""}|${i.envaseCantidad ?? ""}|${i.envaseUnidad ?? ""}|${i.concentracionValor ?? ""}|${i.concentracionUnidad ?? ""}`;

// Controla los ítems del pedido nuevo contra el formulario autorizado del afiliado
// elegido (droga + cálculo de días de cobertura y entregas previas). Espera un
// momento después de escribir, mantiene el último estado atenuado y nunca frena nada.
export function useControlMedicacion(afiliadoId: number | null, items: readonly ItemBorrador[]) {
  const [respuestas, setRespuestas] = useState<{ afiliadoId: number; porClave: Record<string, Respuesta> } | null>(null);
  const [fallo, setFallo] = useState<{ afiliadoId: number; consulta: string } | null>(null);
  const secuencia = useRef(0);

  const consulta = useMemo(
    () =>
      JSON.stringify(
        items.map((i) => ({
          k: i.clave,
          d: i.drogaId,
          t: i.descripcion,
          c: i.cantidad ?? "",
          ec: i.envaseCantidad ?? "",
          eu: i.envaseUnidad ?? "",
          cv: i.concentracionValor ?? "",
          cu: i.concentracionUnidad ?? "",
        })),
      ),
    [items],
  );
  const hayParaControlar = useMemo(() => items.some((i) => hayQueControlar(aItem(i))), [items]);

  useEffect(() => {
    if (afiliadoId === null) return;
    const lista = JSON.parse(consulta) as {
      k: string;
      d: string;
      t: string;
      c: string;
      ec: string;
      eu: string;
      cv: string;
      cu: string;
    }[];
    const paraControlar = lista
      .map((i) => ({
        clave: i.k,
        drogaId: i.d,
        descripcion: i.t,
        cantidad: i.c,
        envaseCantidad: i.ec,
        envaseUnidad: i.eu,
        concentracionValor: i.cv,
        concentracionUnidad: i.cu,
      }))
      .filter((i) => hayQueControlar(aItem(i)));
    const mia = ++secuencia.current;
    if (paraControlar.length === 0) return;
    const espera = setTimeout(async () => {
      const r = await controlarItemsPedido({ afiliadoId, items: paraControlar.map(aItem) }).catch(() => null);
      if (mia !== secuencia.current) return;
      if (!r || !r.ok) {
        setFallo({ afiliadoId, consulta });
        return;
      }
      setFallo(null);
      const porClave: Record<string, Respuesta> = {};
      paraControlar.forEach((i, n) => {
        porClave[i.clave] = { huella: huellaDe(i), control: r.controles[n] };
      });
      setRespuestas({ afiliadoId, porClave });
    }, ESPERA_MS);
    return () => clearTimeout(espera);
  }, [afiliadoId, consulta]);

  // El aviso de falla desaparece apenas no queda nada para controlar o el usuario vuelve a escribir.
  const falloActivo =
    afiliadoId !== null && hayParaControlar && fallo !== null && fallo.afiliadoId === afiliadoId && fallo.consulta === consulta;

  // Mantiene el último estado conocido de cada ítem mientras se escribe (se atenúa, no parpadea).
  const { controles, actualizando } = useMemo(() => {
    const c: Record<string, ControlItem> = {};
    const act: Record<string, boolean> = {};
    for (const i of items) {
      const tieneAlgo = hayQueControlar(aItem(i));
      if (!tieneAlgo || afiliadoId === null) {
        c[i.clave] = SIN_CONTROL;
        act[i.clave] = false;
        continue;
      }
      const r = respuestas && respuestas.afiliadoId === afiliadoId ? respuestas.porClave[i.clave] : undefined;
      if (r) {
        c[i.clave] = r.control;
        act[i.clave] = !falloActivo && r.huella !== huellaDe(i);
      } else {
        c[i.clave] = SIN_CONTROL;
        act[i.clave] = !falloActivo;
      }
    }
    return { controles: c, actualizando: act };
  }, [items, respuestas, afiliadoId, falloActivo]);

  const resumen: ResumenControl = useMemo(() => resumirControl(Object.values(controles)), [controles]);
  const controlando = afiliadoId !== null && !falloActivo && Object.values(actualizando).some(Boolean);
  return { controles, actualizando, resumen, controlando, fallo: falloActivo };
}

function aItem(i: ItemBorrador): ItemParaControl {
  const cant = parsearDecimalDosis(i.cantidad);
  const envCant = parsearDecimalDosis(i.envaseCantidad);
  const envUnid = esUnidadDosis(i.envaseUnidad) ? i.envaseUnidad : null;
  const concVal = parsearDecimalDosis(i.concentracionValor);
  const concUnid = esUnidadConcentracion(i.concentracionUnidad) ? i.concentracionUnidad : null;
  return {
    drogaId: i.drogaId === "" ? null : Number(i.drogaId),
    descripcion: i.descripcion,
    ...(typeof cant === "number" && cant <= 10000 ? { cantidad: Math.round(cant * 100) / 100 } : {}),
    ...(typeof envCant === "number" && envUnid ? { envaseCantidad: envCant, envaseUnidad: envUnid } : {}),
    ...(typeof concVal === "number" && concUnid ? { concentracionValor: concVal, concentracionUnidad: concUnid } : {}),
  };
}
