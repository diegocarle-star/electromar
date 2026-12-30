import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RECIBOS_DEMO } from "@/lib/recibos/demo";
import { ordenarRecibos, type MiRecibo, type TipoRecibo } from "@/lib/recibos/formato";

// Modo "Datos de ejemplo": muestra recibos inventados y no consulta la base.
// Sirve para revisar las pantallas mientras la migración de recibos no está
// aplicada. Se prende con RECIBOS_DEMO=1 (solo en .env.local, nunca en Vercel).
export function modoDemo(): boolean {
  return process.env.RECIBOS_DEMO === "1";
}

export type MisRecibos = {
  origen: "base" | "demo";
  recibos: MiRecibo[];
  error: boolean; // no se pudo leer (por ejemplo, la base todavía no tiene las tablas)
};

type FilaLote = { periodo: string; tipo: string; estado: string; publicado_en: string | null };

// Los recibos publicados de quien consulta. RLS ya filtra (un empleado solo
// recibe los suyos), pero igual pedimos "los míos y publicados": quien carga
// recibos puede leer los de todos, y esta pantalla es solo para los propios.
export async function getMisRecibos(perfilId: string): Promise<MisRecibos> {
  if (modoDemo()) return { origen: "demo", recibos: ordenarRecibos(RECIBOS_DEMO), error: false };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recibos")
    .select("id, visto_en, recibo_lotes!inner(periodo, tipo, estado, publicado_en)")
    .eq("perfil_id", perfilId)
    .eq("recibo_lotes.estado", "publicado");

  if (error) {
    // Solo el código del error: nada de nombres de archivo ni de personas.
    console.error("No se pudieron leer los recibos:", error.code ?? "sin_codigo");
    return { origen: "base", recibos: [], error: true };
  }

  const recibos = (data ?? []).flatMap((fila) => {
    const lote = (Array.isArray(fila.recibo_lotes) ? fila.recibo_lotes[0] : fila.recibo_lotes) as FilaLote | null;
    if (!lote) return [];
    return [
      {
        id: fila.id as string,
        periodo: lote.periodo,
        tipo: lote.tipo as TipoRecibo,
        disponibleDesde: lote.publicado_en,
        vistoEn: fila.visto_en as string | null,
      },
    ];
  });
  return { origen: "base", recibos: ordenarRecibos(recibos), error: false };
}
