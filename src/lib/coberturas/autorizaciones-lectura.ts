import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { leerBandeja, leerDetalle, TAMANO_PAGINA } from "@/lib/coberturas/formularios/bandeja";
import type { Bandeja, DetalleFormulario, VistaBandeja } from "@/lib/coberturas/formularios/tipos";

// Lecturas del médico: SOLO por las RPC cob_formularios_* (el médico no tiene
// políticas sobre las tablas cob_*). Nada de datos de salud en logs: solo códigos.

// null si falla (la pantalla muestra un error): nunca el error crudo.
export async function getBandejaMedico(vista: VistaBandeja, desde: number): Promise<Bandeja | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_formularios_bandeja", { p_vista: vista, p_limite: TAMANO_PAGINA, p_desde: desde });
  if (error) {
    console.error("cob_formularios_bandeja:", error.code ?? "sin_codigo");
    return null;
  }
  return leerBandeja(data);
}

export type LecturaDetalle = { tipo: "ok"; detalle: DetalleFormulario } | { tipo: "no_disponible" } | { tipo: "error" };

// CADA llamada a cob_formulario_detalle deja un acceso anotado (quién abrió
// qué): se llama una sola vez por apertura. `cache` evita que dos partes de
// la misma página (por ejemplo, un layout) la repitan en el mismo pedido.
export const getDetalleFormulario = cache(async (id: number): Promise<LecturaDetalle> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_formulario_detalle", { p_id: id });
  if (error) {
    // Una solicitud cancelada o que no existe es un estado claro, no un fallo.
    if (error.message.includes("solicitud_no_encontrada")) return { tipo: "no_disponible" };
    console.error("cob_formulario_detalle:", error.code ?? "sin_codigo");
    return { tipo: "error" };
  }
  const detalle = leerDetalle(data);
  return detalle ? { tipo: "ok", detalle } : { tipo: "error" };
});

// Cuántos formularios esperan al médico (la tarjeta del inicio). Si falla, null:
// es un extra, nunca debe romper el inicio.
export async function contarPendientesFormularios(): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_formularios_pendientes");
  if (error || typeof data !== "number") {
    if (error) console.error("cob_formularios_pendientes:", error.code ?? "sin_codigo");
    return null;
  }
  return data;
}
