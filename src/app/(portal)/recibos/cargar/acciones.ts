"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { modoDemo } from "@/lib/recibos";
import { exigirCargaRecibos } from "@/lib/recibos-carga";
import { almacenDemo, EMPLEADOS_DEMO, nuevoIdReciboDemo } from "@/lib/recibos/demo-carga";
import {
  esRutaDeLote,
  esTipo,
  esUuid,
  limpiarNombreArchivo,
  periodoDesde,
  TAMANO_MAXIMO,
} from "@/lib/recibos/formato";

// Acciones de "Cargar recibos". Cada una vuelve a comprobar el permiso
// (exigirCargaRecibos) y la base lo comprueba otra vez (RLS y funciones):
// la pantalla nunca es la única barrera.
// En los registros (console.error) va solo el código del error: nunca
// nombres de archivo ni de personas.

export type Resultado = { ok?: boolean; error?: string; aviso?: string };

// Mensajes para los errores que devuelven las funciones de la base.
const ERRORES: Record<string, string> = {
  sin_permiso: "No tenés permiso para cargar recibos.",
  no_existe: "Esa carga ya no existe.",
  ya_publicado: "Esta carga ya está publicada.",
  sin_asignados: "No hay ningún recibo asignado: asigná al menos uno antes de publicar.",
  no_publicado: "Esta carga todavía es un borrador: agregá el recibo con la carga normal.",
  empleado_invalido: "Elegí una persona activa.",
  ya_tiene_recibo: "Esa persona ya tiene un recibo en esta carga.",
  demasiados_pedidos: "Hiciste muchos pedidos seguidos. Probá de nuevo en un rato.",
};

function traducir(error: { message?: string; code?: string }, contexto: string): string {
  const conocido = Object.keys(ERRORES).find((clave) => error.message?.includes(clave));
  if (conocido) return ERRORES[conocido];
  console.error(`${contexto}:`, error.code ?? "sin_codigo");
  return "No se pudo completar. Probá de nuevo.";
}

const esId = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

// ---------------------------------------------------------------------
// Nueva carga (o abrir la que ya existe para ese período y tipo)
// ---------------------------------------------------------------------
export async function crearLote(_prev: Resultado, formData: FormData): Promise<Resultado> {
  await exigirCargaRecibos();

  const periodo = periodoDesde(Number(formData.get("anio")), Number(formData.get("mes")));
  const tipo = String(formData.get("tipo") ?? "");
  if (!periodo) return { error: "Elegí un mes y un año válidos." };
  if (!esTipo(tipo)) return { error: "Elegí el tipo de recibo." };

  let id: number;
  if (modoDemo()) {
    const a = almacenDemo();
    const existente = a.lotes.find((l) => l.periodo === periodo && l.tipo === tipo);
    if (existente) id = existente.id;
    else {
      id = a.proximoLote++;
      a.lotes.push({ id, periodo, tipo, estado: "borrador", creadoEn: new Date().toISOString(), publicadoEn: null });
    }
  } else {
    const supabase = await createClient();
    // Si ya existe ese período y tipo, se abre en vez de duplicarlo.
    const { data: existente } = await supabase
      .from("recibo_lotes")
      .select("id")
      .eq("periodo", periodo)
      .eq("tipo", tipo)
      .maybeSingle();
    if (existente) id = existente.id;
    else {
      const { data, error } = await supabase.from("recibo_lotes").insert({ periodo, tipo }).select("id").single();
      if (error || !data) return { error: traducir(error ?? {}, "crearLote") };
      id = data.id;
    }
  }
  redirect(`/recibos/cargar/${id}`);
}

export async function borrarLote(loteId: number): Promise<Resultado> {
  await exigirCargaRecibos();
  if (!esId(loteId)) return { error: ERRORES.no_existe };

  if (modoDemo()) {
    const a = almacenDemo();
    const l = a.lotes.find((x) => x.id === loteId);
    if (!l || l.estado !== "borrador" || a.recibos.some((r) => r.loteId === loteId)) {
      return { error: "Solo se puede borrar una carga en borrador y sin archivos." };
    }
    a.lotes = a.lotes.filter((x) => x.id !== loteId);
  } else {
    const supabase = await createClient();
    // RLS: solo borradores. La clave foránea impide borrarlo si tiene recibos.
    const { data, error } = await supabase.from("recibo_lotes").delete().eq("id", loteId).select("id");
    if (error || !data?.length) return { error: "Solo se puede borrar una carga en borrador y sin archivos." };
  }
  redirect("/recibos/cargar?ok=borrada");
}

// ---------------------------------------------------------------------
// Registrar un archivo ya subido a Storage (carga en borrador)
// ---------------------------------------------------------------------
type DatosArchivo = { loteId: number; ruta: string; nombre: string; tamano: number; perfilId: string | null };

function validarArchivo(d: DatosArchivo): string | null {
  if (!esId(d.loteId)) return ERRORES.no_existe;
  if (!modoDemo() && !esRutaDeLote(String(d.ruta), d.loteId)) return "La ruta del archivo no es válida.";
  if (!Number.isInteger(d.tamano) || d.tamano <= 0 || d.tamano > TAMANO_MAXIMO) return "El archivo pesa más de 4 MB.";
  if (d.perfilId !== null && !esUuid(String(d.perfilId))) return ERRORES.empleado_invalido;
  return null;
}

export async function registrarRecibo(d: DatosArchivo): Promise<Resultado & { perfilId?: string | null }> {
  await exigirCargaRecibos();
  const invalido = validarArchivo(d);
  if (invalido) return { error: invalido };
  const nombre = limpiarNombreArchivo(String(d.nombre));

  if (modoDemo()) {
    const a = almacenDemo();
    const lote = a.lotes.find((l) => l.id === d.loteId);
    if (!lote || lote.estado !== "borrador") return { error: ERRORES.ya_publicado };
    const repetido = d.perfilId !== null && a.recibos.some((r) => r.loteId === d.loteId && r.perfilId === d.perfilId);
    const perfilId = repetido ? null : d.perfilId;
    a.recibos.push({
      id: nuevoIdReciboDemo(),
      loteId: d.loteId,
      perfilId,
      nombreOriginal: nombre,
      tamano: d.tamano,
      subidoEn: new Date().toISOString(),
      vistoEn: null,
    });
    return { ok: true, perfilId, aviso: repetido ? ERRORES.ya_tiene_recibo : undefined };
  }

  const supabase = await createClient();
  const fila = { lote_id: d.loteId, archivo_path: d.ruta, nombre_original: nombre, tamano_bytes: d.tamano };
  let { error } = await supabase.from("recibos").insert({ ...fila, perfil_id: d.perfilId });
  // Si la persona sugerida ya tiene un recibo en esta carga, se guarda sin
  // asignar y se avisa: nunca se pisa ni se duplica.
  if (error?.code === "23505" && d.perfilId !== null && error.message.includes("perfil_id")) {
    ({ error } = await supabase.from("recibos").insert({ ...fila, perfil_id: null }));
    if (!error) return { ok: true, perfilId: null, aviso: ERRORES.ya_tiene_recibo };
  }
  if (error) return { error: traducir(error, "registrarRecibo") };
  return { ok: true, perfilId: d.perfilId };
}

// ---------------------------------------------------------------------
// Revisión: asignar o quitar (solo en borrador; lo garantiza RLS)
// ---------------------------------------------------------------------
export async function asignarRecibo(reciboId: string, perfilId: string | null): Promise<Resultado> {
  await exigirCargaRecibos();
  if (!esUuid(String(reciboId))) return { error: "No se encontró el recibo." };
  if (perfilId !== null && !esUuid(String(perfilId))) return { error: ERRORES.empleado_invalido };

  if (modoDemo()) {
    const a = almacenDemo();
    const r = a.recibos.find((x) => x.id === reciboId);
    const lote = a.lotes.find((l) => l.id === r?.loteId);
    if (!r || lote?.estado !== "borrador") return { error: ERRORES.ya_publicado };
    if (perfilId && a.recibos.some((x) => x.loteId === r.loteId && x.perfilId === perfilId && x.id !== r.id)) {
      return { error: ERRORES.ya_tiene_recibo };
    }
    if (perfilId && !EMPLEADOS_DEMO.some((e) => e.id === perfilId && e.activo)) return { error: ERRORES.empleado_invalido };
    r.perfilId = perfilId;
    refresh();
    return { ok: true };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.from("recibos").update({ perfil_id: perfilId }).eq("id", reciboId).select("id");
  if (error?.code === "23505") return { error: ERRORES.ya_tiene_recibo };
  if (error) return { error: traducir(error, "asignarRecibo") };
  if (!data?.length) return { error: "No se pudo cambiar: la carga ya está publicada." };
  refresh();
  return { ok: true };
}

export async function quitarRecibo(reciboId: string): Promise<Resultado> {
  await exigirCargaRecibos();
  if (!esUuid(String(reciboId))) return { error: "No se encontró el recibo." };

  if (modoDemo()) {
    const a = almacenDemo();
    const r = a.recibos.find((x) => x.id === reciboId);
    const lote = a.lotes.find((l) => l.id === r?.loteId);
    if (!r || lote?.estado !== "borrador") return { error: "No se puede quitar: la carga ya está publicada." };
    a.recibos = a.recibos.filter((x) => x.id !== reciboId);
    refresh();
    return { ok: true };
  }

  const supabase = await createClient();
  const { data: recibo } = await supabase.from("recibos").select("archivo_path").eq("id", reciboId).maybeSingle();
  if (!recibo) return { error: "No se encontró el recibo." };
  // RLS: solo en borrador. Queda el evento "eliminado".
  const { data, error } = await supabase.from("recibos").delete().eq("id", reciboId).select("id");
  if (error) return { error: traducir(error, "quitarRecibo") };
  if (!data?.length) return { error: "No se puede quitar: la carga ya está publicada." };

  // Después de borrar la fila, el archivo. Si esto falla, el archivo queda
  // huérfano en Storage pero nadie lo puede ver (no tiene recibo).
  const { error: errorArchivo } = await supabase.storage.from("recibos").remove([recibo.archivo_path]);
  if (errorArchivo) console.error("quitarRecibo (archivo):", errorArchivo.name ?? "sin_codigo");
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------
// Publicar
// ---------------------------------------------------------------------
export async function publicarLote(loteId: number): Promise<Resultado & { publicados?: number; sinAsignar?: number }> {
  await exigirCargaRecibos();
  if (!esId(loteId)) return { error: ERRORES.no_existe };

  if (modoDemo()) {
    const a = almacenDemo();
    const lote = a.lotes.find((l) => l.id === loteId);
    if (!lote) return { error: ERRORES.no_existe };
    if (lote.estado !== "borrador") return { error: ERRORES.ya_publicado };
    const propios = a.recibos.filter((r) => r.loteId === loteId);
    const publicados = propios.filter((r) => r.perfilId !== null).length;
    if (publicados === 0) return { error: ERRORES.sin_asignados };
    lote.estado = "publicado";
    lote.publicadoEn = new Date().toISOString();
    refresh();
    return { ok: true, publicados, sinAsignar: propios.length - publicados };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publicar_lote", { p_lote: loteId });
  if (error) return { error: traducir(error, "publicar_lote") };
  refresh();
  return { ok: true, publicados: Number(data?.publicados ?? 0), sinAsignar: Number(data?.sin_asignar ?? 0) };
}

// ---------------------------------------------------------------------
// Agregar el recibo que faltaba a una carga YA publicada
// ---------------------------------------------------------------------
export async function agregarReciboPublicado(d: DatosArchivo): Promise<Resultado> {
  await exigirCargaRecibos();
  if (d.perfilId === null) return { error: ERRORES.empleado_invalido };
  const invalido = validarArchivo(d);
  if (invalido) return { error: invalido };
  const nombre = limpiarNombreArchivo(String(d.nombre));

  if (modoDemo()) {
    const a = almacenDemo();
    const lote = a.lotes.find((l) => l.id === d.loteId);
    if (!lote) return { error: ERRORES.no_existe };
    if (lote.estado !== "publicado") return { error: ERRORES.no_publicado };
    if (!EMPLEADOS_DEMO.some((e) => e.id === d.perfilId && e.activo)) return { error: ERRORES.empleado_invalido };
    if (a.recibos.some((r) => r.loteId === d.loteId && r.perfilId === d.perfilId)) return { error: ERRORES.ya_tiene_recibo };
    a.recibos.push({
      id: nuevoIdReciboDemo(),
      loteId: d.loteId,
      perfilId: d.perfilId,
      nombreOriginal: nombre,
      tamano: d.tamano,
      subidoEn: new Date().toISOString(),
      vistoEn: null,
    });
    refresh();
    return { ok: true };
  }

  const supabase = await createClient();
  // La función de la base comprueba todo de nuevo (permiso, lote publicado,
  // persona activa y sin recibo) y deja el evento "agregado".
  const { error } = await supabase.rpc("agregar_recibo_publicado", {
    p_lote: d.loteId,
    p_perfil: d.perfilId,
    p_path: d.ruta,
    p_nombre: nombre,
    p_tamano: d.tamano,
  });
  if (error) return { error: traducir(error, "agregar_recibo_publicado") };
  refresh();
  return { ok: true };
}
