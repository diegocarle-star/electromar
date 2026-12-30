import "server-only";
import { createClient } from "@/lib/supabase/server";

export type Herramienta = {
  id: number;
  slug: string;
  nombre: string;
  descripcion: string | null;
  tipo: "interna" | "enlace";
  configurada: boolean; // tiene destino cargado
  area: string | null;
  // Solo las internas por permiso (ver herramientas-internas.ts): ruta propia, sin pasar por /ir/<slug>.
  destinoDirecto?: string;
  // Solo las internas por permiso: un texto corto bajo el nombre (por ejemplo, "2 pendientes").
  nota?: string;
};

// Lista las herramientas activas que el usuario puede ver. El filtro de
// permisos lo hace RLS en la base; acá filtramos `activa = true` porque la
// política de lectura deja que los admins vean también herramientas dadas de
// baja (como `horas-extra`) y la interfaz no debe mostrarlas.
export async function getHerramientas(): Promise<Herramienta[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("herramientas")
    .select("id, slug, nombre, descripcion, tipo, destino, areas(nombre)")
    .eq("activa", true)
    .order("orden", { ascending: true })
    .order("nombre", { ascending: true });

  if (error) {
    console.error("No se pudieron leer las herramientas:", error.message);
    return [];
  }

  return (data ?? []).map((h) => {
    const area = Array.isArray(h.areas) ? h.areas[0] : h.areas;
    return {
      id: h.id,
      slug: h.slug,
      nombre: h.nombre,
      descripcion: h.descripcion,
      tipo: h.tipo as Herramienta["tipo"],
      configurada: Boolean(h.destino),
      area: (area as { nombre?: string } | null)?.nombre ?? null,
    };
  });
}

// Agrupa por área, manteniendo el orden. Las que no tienen área van a "General",
// que va siempre al final (antes dependía de que sus herramientas tuvieran el
// orden más alto; así el orden solo decide la posición DENTRO de cada grupo).
export function agruparPorArea(lista: Herramienta[]) {
  const grupos = new Map<string, Herramienta[]>();
  for (const h of lista) {
    const clave = h.area ?? "General";
    grupos.set(clave, [...(grupos.get(clave) ?? []), h]);
  }
  const general = grupos.get("General");
  grupos.delete("General");
  if (general) grupos.set("General", general);
  return Array.from(grupos, ([area, herramientas]) => ({ area, herramientas }));
}
