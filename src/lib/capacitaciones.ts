import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { PreguntaEditor } from "@/lib/capacitaciones/validar";
import { esSerie, type Serie } from "@/lib/capacitaciones/series";

export type Opcion = { id: number; texto: string };
export type Pregunta = { id: number; enunciado: string; opciones: Opcion[] };

export type Capacitacion = {
  id: number;
  titulo: string;
  descripcion: string;
  videoId: string;
  publicada: boolean;
  orden: number;
  serie: Serie;
  preguntas: Pregunta[];
};

export type Puntaje = { correctas: number; total: number };

export type ResumenCapacitacion = {
  id: number;
  titulo: string;
  descripcion: string;
  publicada: boolean;
  cantidadPreguntas: number;
  mejor: Puntaje | null; // mejor intento del usuario que mira
};

type FilaOpcion = { id: number; texto: string; orden: number };
type FilaPregunta = { id: number; enunciado: string; orden: number; capacitacion_opciones: FilaOpcion[] | null };

const porOrden = <T extends { orden: number; id: number }>(a: T, b: T) => a.orden - b.orden || a.id - b.id;

const mejorDe = (intentos: Puntaje[]): Puntaje | null =>
  intentos.reduce<Puntaje | null>(
    (mejor, i) => (!mejor || i.correctas / i.total > mejor.correctas / mejor.total ? i : mejor),
    null,
  );

// Capacitaciones de una serie que puede ver quien consulta. El filtro de
// permisos lo hace RLS: un empleado recibe solo las publicadas; un admin,
// también los borradores. El de serie es solo para mostrar cada apartado.
export async function getCapacitaciones(perfilId: string, serie: Serie): Promise<ResumenCapacitacion[]> {
  const supabase = await createClient();
  const [lista, intentos] = await Promise.all([
    supabase
      .from("capacitaciones")
      .select("id, titulo, descripcion, publicada, orden, capacitacion_preguntas(id)")
      .eq("serie", serie)
      .order("orden", { ascending: true })
      .order("id", { ascending: true }),
    // Un admin podría leer los intentos de todos: acá pedimos solo los propios.
    supabase.from("capacitacion_intentos").select("capacitacion_id, correctas, total").eq("perfil_id", perfilId),
  ]);

  if (lista.error) {
    console.error("No se pudieron leer las capacitaciones:", lista.error.message);
    return [];
  }

  return (lista.data ?? []).map((c) => ({
    id: c.id,
    titulo: c.titulo,
    descripcion: c.descripcion,
    publicada: c.publicada,
    cantidadPreguntas: (c.capacitacion_preguntas ?? []).length,
    mejor: mejorDe((intentos.data ?? []).filter((i) => i.capacitacion_id === c.id)),
  }));
}

// Cuántas capacitaciones ve quien consulta en cada apartado (para las
// tarjetas de /capacitaciones). RLS decide: un admin cuenta también borradores.
export async function getCantidadPorSerie(): Promise<Record<Serie, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("capacitaciones").select("serie");
  if (error) console.error("No se pudieron contar las capacitaciones:", error.message);
  const cantidad: Record<Serie, number> = { ia: 0, multisoft: 0, botmaker: 0 };
  for (const c of data ?? []) {
    if (esSerie(c.serie)) cantidad[c.serie] += 1;
  }
  return cantidad;
}

// Una capacitación con su cuestionario, SIN las respuestas correctas
// (esa tabla no se consulta acá, y RLS tampoco se la daría a un empleado).
export async function getCapacitacion(id: number): Promise<Capacitacion | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("capacitaciones")
    .select(
      "id, titulo, descripcion, video_id, publicada, orden, serie, capacitacion_preguntas(id, enunciado, orden, capacitacion_opciones(id, texto, orden))",
    )
    .eq("id", id)
    .maybeSingle();

  if (error) console.error("No se pudo leer la capacitación:", error.message);
  if (!data) return null;

  const preguntas = ((data.capacitacion_preguntas ?? []) as FilaPregunta[]).sort(porOrden).map((p) => ({
    id: p.id,
    enunciado: p.enunciado,
    opciones: (p.capacitacion_opciones ?? []).sort(porOrden).map((o) => ({ id: o.id, texto: o.texto })),
  }));

  return {
    id: data.id,
    titulo: data.titulo,
    descripcion: data.descripcion,
    videoId: data.video_id,
    publicada: data.publicada,
    orden: data.orden,
    serie: data.serie as Serie,
    preguntas,
  };
}

// Mejor intento de una persona en una capacitación.
export async function getMejorIntento(capacitacionId: number, perfilId: string): Promise<Puntaje | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("capacitacion_intentos")
    .select("correctas, total")
    .eq("capacitacion_id", capacitacionId)
    .eq("perfil_id", perfilId);
  return mejorDe(data ?? []);
}

// ---------------------------------------------------------------------
// Solo para el panel de admin (RLS no le devuelve esto a nadie más).
// ---------------------------------------------------------------------

// El cuestionario en el formato del editor, con la respuesta correcta marcada.
export async function getPreguntasEditor(capacitacion: Capacitacion): Promise<PreguntaEditor[]> {
  if (capacitacion.preguntas.length === 0) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("capacitacion_correctas")
    .select("pregunta_id, opcion_id")
    .in(
      "pregunta_id",
      capacitacion.preguntas.map((p) => p.id),
    );
  const correctaDe = new Map((data ?? []).map((c) => [c.pregunta_id as number, c.opcion_id as number]));

  return capacitacion.preguntas.map((p) => ({
    enunciado: p.enunciado,
    opciones: p.opciones.map((o) => o.texto),
    correcta: Math.max(
      0,
      p.opciones.findIndex((o) => o.id === correctaDe.get(p.id)),
    ),
  }));
}

export type FilaAdmin = {
  id: number;
  titulo: string;
  publicada: boolean;
  orden: number;
  serie: Serie;
  cantidadPreguntas: number;
  personas: number; // cuántas personas distintas respondieron
};

export async function getCapacitacionesAdmin(): Promise<FilaAdmin[]> {
  const supabase = await createClient();
  const [lista, intentos] = await Promise.all([
    supabase
      .from("capacitaciones")
      .select("id, titulo, publicada, orden, serie, capacitacion_preguntas(id)")
      // Agrupadas por apartado (alfabético por serie) y después por orden.
      .order("serie", { ascending: true })
      .order("orden", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("capacitacion_intentos").select("capacitacion_id, perfil_id, autor_usuario").limit(5000),
  ]);

  return (lista.data ?? []).map((c) => ({
    id: c.id,
    titulo: c.titulo,
    publicada: c.publicada,
    orden: c.orden,
    serie: c.serie as Serie,
    cantidadPreguntas: (c.capacitacion_preguntas ?? []).length,
    personas: new Set(
      (intentos.data ?? []).filter((i) => i.capacitacion_id === c.id).map((i) => i.perfil_id ?? i.autor_usuario),
    ).size,
  }));
}

export type ResultadoPersona = {
  clave: string;
  nombre: string;
  usuario: string | null;
  intentos: number;
  primero: Puntaje;
  mejor: Puntaje;
  ultimoEn: string;
};

// Resultados de una capacitación, una fila por persona.
export async function getResultados(capacitacionId: number): Promise<ResultadoPersona[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("capacitacion_intentos")
    .select("perfil_id, autor_usuario, autor_nombre, correctas, total, creado_en")
    .eq("capacitacion_id", capacitacionId)
    .order("creado_en", { ascending: true })
    .limit(5000);
  if (error) console.error("No se pudieron leer los resultados:", error.message);

  const porPersona = new Map<string, ResultadoPersona>();
  for (const i of data ?? []) {
    const clave = String(i.perfil_id ?? i.autor_usuario ?? "borrado");
    const puntaje = { correctas: i.correctas, total: i.total };
    const fila = porPersona.get(clave);
    if (!fila) {
      porPersona.set(clave, {
        clave,
        nombre: i.autor_nombre ?? i.autor_usuario ?? "Usuario borrado",
        usuario: i.autor_usuario,
        intentos: 1,
        primero: puntaje,
        mejor: puntaje,
        ultimoEn: i.creado_en,
      });
    } else {
      fila.intentos += 1;
      fila.mejor = mejorDe([fila.mejor, puntaje]) ?? puntaje;
      fila.ultimoEn = i.creado_en;
    }
  }
  return Array.from(porPersona.values()).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}
