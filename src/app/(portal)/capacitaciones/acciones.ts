"use server";

import { createClient } from "@/lib/supabase/server";
import { exigirUsuarioHabilitado } from "@/lib/auth";

export type DetalleRespuesta = { pregunta: number; correcta: number | null; acerto: boolean };

export type EstadoCuestionario = {
  error?: string;
  resultado?: {
    correctas: number;
    total: number;
    detalle: DetalleRespuesta[];
    // Lo que la persona había elegido al enviar: { idPregunta: idOpcion }
    elegidas: Record<string, number>;
  };
};

// Mensajes para los errores que devuelve la función de la base.
const ERRORES: Record<string, string> = {
  no_autorizado: "Tu cuenta no está habilitada para responder.",
  no_disponible: "Esta capacitación ya no está disponible.",
  sin_preguntas: "Esta capacitación no tiene preguntas.",
  faltan_respuestas: "Faltan preguntas por responder. Si el cuestionario cambió, recargá la página.",
  demasiados_intentos: "Hiciste muchos intentos seguidos. Probá de nuevo en un rato.",
};

export async function responderCapacitacion(
  _prev: EstadoCuestionario,
  formData: FormData,
): Promise<EstadoCuestionario> {
  const usuario = await exigirUsuarioHabilitado();
  if (!usuario.activo) return { error: ERRORES.no_autorizado };

  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return { error: ERRORES.no_disponible };

  // Los campos del formulario se llaman "p-<id de pregunta>" y valen el id de la opción.
  const elegidas: Record<string, number> = {};
  for (const [campo, valor] of formData.entries()) {
    if (!campo.startsWith("p-")) continue;
    const pregunta = Number(campo.slice(2));
    const opcion = Number(valor);
    if (Number.isInteger(pregunta) && Number.isInteger(opcion)) elegidas[String(pregunta)] = opcion;
  }

  // La corrección la hace la base: las respuestas correctas nunca llegan acá
  // antes de responder, y el intento queda anotado a nombre de quien tiene la sesión.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("responder_capacitacion", {
    p_capacitacion: id,
    p_respuestas: elegidas,
  });

  if (error) {
    const conocido = Object.keys(ERRORES).find((clave) => error.message.includes(clave));
    if (!conocido) console.error("responder_capacitacion:", error.message);
    return { error: conocido ? ERRORES[conocido] : "No se pudieron enviar las respuestas. Probá de nuevo." };
  }

  return {
    resultado: {
      correctas: Number(data?.correctas ?? 0),
      total: Number(data?.total ?? 0),
      detalle: (data?.detalle ?? []) as DetalleRespuesta[],
      elegidas,
    },
  };
}
