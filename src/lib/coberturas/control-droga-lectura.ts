import "server-only";
import {
  argumentosRpcControl,
  controlGuardado,
  parsearControl,
  type ControlItem,
  type ItemParaControl,
  type MedicamentoAutorizado,
} from "@/lib/coberturas/control-droga";
import { vencimientoFormulario } from "@/lib/coberturas/cronicidad";
import { createClient } from "@/lib/supabase/server";

// Lectura del control de la droga contra el formulario autorizado. La regla vive en la
// base (cob_controlar_medicacion): acá solo se pregunta y se lee. Los errores llevan
// solo el código, nunca descripciones ni nombres.

// Para la pantalla del pedido nuevo (y el "hoy" del detalle): null si no se pudo.
export async function controlarMedicacion(afiliadoId: number, items: ItemParaControl[]): Promise<ControlItem[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cob_controlar_medicacion", argumentosRpcControl({ afiliadoId, items }));
  if (error) {
    console.error("cob_controlar_medicacion falló:", error.code ?? "sin_codigo");
    return null;
  }
  return parsearControl(data, items.length);
}

type ItemConControl = {
  id: number;
  drogaId: number | null;
  descripcion: string;
  control_estado: unknown;
  control_motivo?: unknown;
  control_solicitud_id: unknown;
  control_medicamento_id: unknown;
  control_en_pendiente: unknown;
  cobertura_estado?: unknown;
  cobertura_dias?: unknown;
  cobertura_pedido_anterior_id?: unknown;
  cobertura_hasta_anterior?: unknown;
};

const id = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);

export type ControlDeItem = { guardado: ControlItem; hoy: ControlItem | null };

// Lo guardado al crear cada ítem (con el medicamento y el vencimiento, que son datos
// inmutables del formulario) y, si algo no estaba autorizado, cómo está hoy.
export async function leerControlDeItems(afiliadoId: number, items: ItemConControl[]): Promise<Map<number, ControlDeItem>> {
  const salida = new Map<number, ControlDeItem>();
  const conControl = items.filter((i) => typeof i.control_estado === "string");
  if (conControl.length === 0) return salida;

  const supabase = await createClient();
  const idsMed = [...new Set(conControl.map((i) => id(i.control_medicamento_id)).filter((x): x is number => x !== null))];
  const idsSol = [...new Set(conControl.map((i) => id(i.control_solicitud_id)).filter((x): x is number => x !== null))];

  const [medRes, solRes] = await Promise.all([
    idsMed.length > 0
      ? supabase.from("cob_formularios_medicamentos").select("id, nombre_generico, presentacion").in("id", idsMed)
      : Promise.resolve({ data: [], error: null }),
    idsSol.length > 0
      ? supabase.from("cob_formularios_solicitudes").select("id, formulario_id").in("id", idsSol)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (medRes.error) throw new Error(`cob_formularios_medicamentos: ${medRes.error.code ?? "sin_codigo"}`);
  if (solRes.error) throw new Error(`cob_formularios_solicitudes: ${solRes.error.code ?? "sin_codigo"}`);
  const idsForm = [...new Set((solRes.data ?? []).map((s) => id(s.formulario_id)).filter((x): x is number => x !== null))];
  const formRes =
    idsForm.length > 0
      ? await supabase.from("cob_formularios_cronicidad").select("id, fecha").in("id", idsForm)
      : { data: [], error: null };
  if (formRes.error) throw new Error(`cob_formularios_cronicidad: ${formRes.error.code ?? "sin_codigo"}`);

  const medicamentos = new Map<number, MedicamentoAutorizado>(
    (medRes.data ?? []).map((m) => [m.id as number, { nombreGenerico: m.nombre_generico as string, presentacion: m.presentacion as string }]),
  );
  const fechaDeForm = new Map<number, string>((formRes.data ?? []).map((f) => [f.id as number, f.fecha as string]));
    const venceDeSolicitud = new Map<number, string>();
  for (const s of solRes.data ?? []) {
    const fecha = fechaDeForm.get(s.formulario_id as number);
    if (fecha) venceDeSolicitud.set(s.id as number, vencimientoFormulario(fecha));
  }

  // "Hoy": solo hace falta si alguno no estaba autorizado; si la pregunta falla, no se muestra.
  const hay = conControl.filter((i) => i.control_estado !== "autorizada");
  const hoy = hay.length > 0 ? await controlarMedicacion(afiliadoId, hay.map((i) => ({ drogaId: i.drogaId, descripcion: i.descripcion }))) : null;
  const hoyDe = new Map<number, ControlItem>();
  hay.forEach((i, n) => {
    const c = hoy?.[n];
    if (c) hoyDe.set(i.id, c);
  });

  for (const i of conControl) {
    const med = id(i.control_medicamento_id);
    const sol = id(i.control_solicitud_id);
    salida.set(i.id, {
      guardado: controlGuardado(i, med ? (medicamentos.get(med) ?? null) : null, sol ? (venceDeSolicitud.get(sol) ?? null) : null),
      hoy: hoyDe.get(i.id) ?? null,
    });
  }
  return salida;
}

