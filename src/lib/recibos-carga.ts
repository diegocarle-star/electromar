import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual, type Usuario } from "@/lib/auth";
import { modoDemo } from "@/lib/recibos";
import { almacenDemo, EMPLEADOS_DEMO } from "@/lib/recibos/demo-carga";
import type { TipoRecibo } from "@/lib/recibos/formato";

// Datos de la pantalla "Cargar recibos" (solo para quien tiene el permiso
// carga_recibos). Las barreras de verdad están en la base (RLS y funciones):
// este archivo solo lee lo que la base le deja ver a quien consulta.

export type Empleado = { id: string; usuario: string; nombre: string; activo: boolean };

export type ResumenLote = {
  id: number;
  periodo: string;
  tipo: TipoRecibo;
  estado: "borrador" | "publicado";
  publicadoEn: string | null;
  recibos: number;
  asignados: number;
  vistos: number;
};

export type ReciboCarga = {
  id: string;
  perfilId: string | null;
  nombreOriginal: string;
  tamano: number;
  subidoEn: string;
  vistoEn: string | null;
};

export type DetalleLote = Omit<ResumenLote, "recibos" | "asignados" | "vistos"> & {
  creadoEn: string;
  recibos: ReciboCarga[];
};

// ¿Quien está usando el portal puede cargar recibos?
// En "Datos de ejemplo" la base todavía no tiene la columna carga_recibos:
// mientras tanto, lo pueden probar los admins (avisado con un cartel).
export const puedeCargarRecibos = cache(async (usuario: Usuario): Promise<boolean> => {
  if (!usuario.activo || usuario.debeCambiarClave) return false;
  if (modoDemo()) return usuario.esAdmin;

  const supabase = await createClient();
  // Consulta aparte (y no dentro de getUsuarioActual): si la base todavía no
  // tiene la migración de recibos, esto falla solo, sin romper el login.
  const { data, error } = await supabase.from("perfiles").select("carga_recibos").eq("id", usuario.id).maybeSingle();
  if (error) return false;
  return Boolean(data?.carga_recibos);
});

// Para páginas y acciones de carga. Sin permiso, al inicio.
export async function exigirCargaRecibos(): Promise<Usuario> {
  const usuario = await getUsuarioActual();
  if (!(await puedeCargarRecibos(usuario))) redirect("/");
  return usuario;
}

// Personas a las que se les puede asignar un recibo (activas e inactivas;
// la pantalla ofrece solo las activas).
export async function getEmpleados(): Promise<Empleado[]> {
  if (modoDemo()) return EMPLEADOS_DEMO;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("empleados_para_recibos");
  if (error) {
    console.error("empleados_para_recibos:", error.code ?? "sin_codigo");
    return [];
  }
  return ((data ?? []) as Empleado[]).map((e) => ({ id: e.id, usuario: e.usuario, nombre: e.nombre, activo: e.activo }));
}

type FilaRecibo = {
  id: string;
  perfil_id: string | null;
  nombre_original: string;
  tamano_bytes: number;
  subido_en: string;
  visto_en: string | null;
};

const contar = (recibos: { perfilId: string | null; vistoEn: string | null }[]) => ({
  recibos: recibos.length,
  asignados: recibos.filter((r) => r.perfilId !== null).length,
  vistos: recibos.filter((r) => r.perfilId !== null && r.vistoEn !== null).length,
});

export async function getLotes(): Promise<{ lotes: ResumenLote[]; error: boolean }> {
  if (modoDemo()) {
    const a = almacenDemo();
    const lotes = a.lotes.map((l) => ({
      id: l.id,
      periodo: l.periodo,
      tipo: l.tipo,
      estado: l.estado,
      publicadoEn: l.publicadoEn,
      ...contar(a.recibos.filter((r) => r.loteId === l.id)),
    }));
    return { lotes: ordenarLotes(lotes), error: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recibo_lotes")
    .select("id, periodo, tipo, estado, publicado_en, recibos(perfil_id, visto_en)")
    .order("periodo", { ascending: false });
  if (error) {
    console.error("No se pudieron leer las cargas de recibos:", error.code ?? "sin_codigo");
    return { lotes: [], error: true };
  }
  const lotes = (data ?? []).map((l) => ({
    id: l.id as number,
    periodo: l.periodo as string,
    tipo: l.tipo as TipoRecibo,
    estado: l.estado as ResumenLote["estado"],
    publicadoEn: l.publicado_en as string | null,
    ...contar(
      ((l.recibos ?? []) as { perfil_id: string | null; visto_en: string | null }[]).map((r) => ({
        perfilId: r.perfil_id,
        vistoEn: r.visto_en,
      })),
    ),
  }));
  return { lotes: ordenarLotes(lotes), error: false };
}

const ORDEN_TIPO: Record<TipoRecibo, number> = { mensual: 0, aguinaldo: 1, otro: 2 };
function ordenarLotes<T extends { periodo: string; tipo: TipoRecibo }>(lotes: T[]): T[] {
  return [...lotes].sort((a, b) => b.periodo.localeCompare(a.periodo) || ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo]);
}

export async function getLote(id: number): Promise<DetalleLote | null> {
  if (modoDemo()) {
    const a = almacenDemo();
    const l = a.lotes.find((x) => x.id === id);
    if (!l) return null;
    return {
      ...l,
      recibos: a.recibos
        .filter((r) => r.loteId === id)
        .map((r) => ({ id: r.id, perfilId: r.perfilId, nombreOriginal: r.nombreOriginal, tamano: r.tamano, subidoEn: r.subidoEn, vistoEn: r.vistoEn })),
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recibo_lotes")
    .select("id, periodo, tipo, estado, creado_en, publicado_en, recibos(id, perfil_id, nombre_original, tamano_bytes, subido_en, visto_en)")
    .eq("id", id)
    .maybeSingle();
  if (error) console.error("No se pudo leer la carga de recibos:", error.code ?? "sin_codigo");
  if (!data) return null;

  return {
    id: data.id,
    periodo: data.periodo,
    tipo: data.tipo as TipoRecibo,
    estado: data.estado as DetalleLote["estado"],
    creadoEn: data.creado_en,
    publicadoEn: data.publicado_en,
    recibos: ((data.recibos ?? []) as FilaRecibo[])
      .map((r) => ({
        id: r.id,
        perfilId: r.perfil_id,
        nombreOriginal: r.nombre_original,
        tamano: r.tamano_bytes,
        subidoEn: r.subido_en,
        vistoEn: r.visto_en,
      }))
      .sort((a, b) => a.subidoEn.localeCompare(b.subidoEn) || a.nombreOriginal.localeCompare(b.nombreOriginal)),
  };
}
