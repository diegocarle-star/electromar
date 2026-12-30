import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ArchivoGuardado, SolicitudFicha } from "@/lib/coberturas/formularios/ficha";
import { nombreVisible } from "@/lib/coberturas/formato";
import { rechazadosSinCorregir, type SolicitudResumen } from "@/lib/coberturas/formularios/rechazados";
import type { EstadoSolicitud, MedicamentoDetalle } from "@/lib/coberturas/formularios/tipos";

// Lecturas de los formularios que autoriza el médico, para quien gestiona
// coberturas: van por las tablas con RLS y la sesión de quien mira (nunca por
// cob_formulario_detalle, que es del médico y anota un acceso cada vez).
// Nada de datos de salud en logs: solo códigos de error.

const TOPE = 500;

type Filas = Record<string, unknown>[];
type Respuesta = { data: unknown; error: { code?: string } | null };

function filas(consulta: string, r: Respuesta): Filas {
  if (r.error) throw new Error(`${consulta}: ${r.error.code ?? "sin_codigo"}`);
  return (r.data ?? []) as Filas;
}

// Agrupa por solicitud (Map.groupBy no está en Node 20).
function agrupar(lista: Filas): Map<number, Filas> {
  const grupos = new Map<number, Filas>();
  for (const fila of lista) {
    const id = fila.solicitud_id as number;
    grupos.set(id, [...(grupos.get(id) ?? []), fila]);
  }
  return grupos;
}

// Todas las solicitudes de un afiliado (la más nueva primero), con medicamentos y archivos.
export async function getSolicitudesAfiliado(afiliadoId: number): Promise<SolicitudFicha[]> {
  const supabase = await createClient();
  const solicitudes = filas(
    "cob_formularios_solicitudes",
    await supabase
      .from("cob_formularios_solicitudes")
      .select(
        "id, estado, cargado_por_nombre, cargado_en, decidido_por_nombre, decidido_en, motivo_rechazo, cancelado_por_nombre, cancelado_en, formulario_id",
      )
      .eq("afiliado_id", afiliadoId)
      .order("id", { ascending: false })
      .limit(TOPE),
  );
  if (solicitudes.length === 0) return [];
  const ids = solicitudes.map((s) => s.id as number);
  const [medicamentos, archivos] = await Promise.all([
    supabase
      .from("cob_formularios_medicamentos")
      .select(
        "id, solicitud_id, nombre_generico, presentacion, dosis_diaria, cambio_dosis, posologia, a_demanda, dosis_cantidad, dosis_unidad, envase_cantidad, envase_unidad, concentracion_valor, concentracion_unidad",
      )
      .in("solicitud_id", ids)
      .order("orden"),
    supabase.from("cob_formularios_archivos").select("id, solicitud_id, nombre, mime, bytes").in("solicitud_id", ids).order("orden"),
  ]);
  const medicamentosDe = agrupar(filas("cob_formularios_medicamentos", medicamentos));
  const archivosDe = agrupar(filas("cob_formularios_archivos", archivos));

  return solicitudes.map((s) => ({
    id: s.id as number,
    estado: s.estado as EstadoSolicitud,
    cargadoPor: s.cargado_por_nombre as string,
    cargadoEn: s.cargado_en as string,
    decididoPor: s.decidido_por_nombre as string | null,
    decididoEn: s.decidido_en as string | null,
    motivoRechazo: s.motivo_rechazo as string | null,
    canceladoPor: s.cancelado_por_nombre as string | null,
    canceladoEn: s.cancelado_en as string | null,
    formularioId: s.formulario_id as number | null,
    medicamentos: (medicamentosDe.get(s.id as number) ?? []).map(
      (m): MedicamentoDetalle => ({
        id: m.id as number,
        nombre_generico: m.nombre_generico as string,
        presentacion: m.presentacion as string,
        dosis_diaria: m.dosis_diaria as string,
        cambio_dosis: m.cambio_dosis as boolean,
        posologia: m.posologia as string,
        a_demanda: m.a_demanda === true,
        dosis_cantidad: m.dosis_cantidad !== null && m.dosis_cantidad !== undefined ? Number(m.dosis_cantidad) : null,
        dosis_unidad: (m.dosis_unidad as MedicamentoDetalle["dosis_unidad"]) ?? null,
        envase_cantidad: m.envase_cantidad !== null && m.envase_cantidad !== undefined ? Number(m.envase_cantidad) : null,
        envase_unidad: (m.envase_unidad as MedicamentoDetalle["envase_unidad"]) ?? null,
        concentracion_valor: m.concentracion_valor !== null && m.concentracion_valor !== undefined ? Number(m.concentracion_valor) : null,
        concentracion_unidad: (m.concentracion_unidad as MedicamentoDetalle["concentracion_unidad"]) ?? null,
      }),
    ),
    archivos: (archivosDe.get(s.id as number) ?? []).map(
      (a): ArchivoGuardado => ({
        id: a.id as string,
        nombre: a.nombre as string,
        mime: a.mime as ArchivoGuardado["mime"],
        bytes: a.bytes as number,
      }),
    ),
  }));
}

export type LineaHistorialMedicacion = {
  id: number;
  descripcion: string;
  origen: "area" | "formulario";
  archivadaEn: string;
};

// La medicación que dejó de estar vigente (la más reciente primero).
export async function getHistorialMedicacion(afiliadoId: number): Promise<LineaHistorialMedicacion[]> {
  const supabase = await createClient();
  return filas(
    "cob_medicacion_historial",
    await supabase
      .from("cob_medicacion_historial")
      .select("id, descripcion, origen, archivada_en")
      .eq("afiliado_id", afiliadoId)
      .order("archivada_en", { ascending: false })
      .order("id")
      .limit(TOPE),
  ).map((h) => ({
    id: h.id as number,
    descripcion: h.descripcion as string,
    origen: h.origen as "area" | "formulario",
    archivadaEn: h.archivada_en as string,
  }));
}

// Los afiliados con un formulario esperando al médico (para el padrón y la
// bandeja de vencimientos). Si falla, no hay marca: es un extra, nunca debe
// romper la lista.
export async function getAfiliadosConPendiente(): Promise<number[]> {
  const supabase = await createClient();
  const r = await supabase.from("cob_formularios_solicitudes").select("afiliado_id").eq("estado", "pendiente").limit(1000);
  if (r.error) {
    console.error("cob_formularios_solicitudes (pendientes):", r.error.code ?? "sin_codigo");
    return [];
  }
  return (r.data ?? []).map((f) => f.afiliado_id as number);
}

export type RechazadoParaCorregir = { afiliadoId: number; solicitudId: number; nombre: string; decididoEn: string | null; decididoPor: string | null };

// Los afiliados activos cuyo último formulario fue rechazado y todavía no se
// corrigió (para la bandeja de vencimientos). Un confidencial va con su código.
// Si falla, lista vacía: es un aviso extra, nunca debe romper la pantalla.
export async function getRechazadosParaCorregir(): Promise<RechazadoParaCorregir[]> {
  try {
    const supabase = await createClient();
    const lista = filas(
      "cob_formularios_solicitudes",
      await supabase
        .from("cob_formularios_solicitudes")
        .select("id, afiliado_id, estado, decidido_en, decidido_por_nombre")
        .order("id", { ascending: false })
        .limit(TOPE * 4),
    );
    const pendientes = rechazadosSinCorregir(lista as unknown as SolicitudResumen[]);
    if (pendientes.length === 0) return [];
    const afiliados = filas(
      "cob_afiliados",
      await supabase
        .from("cob_afiliados")
        .select("id, apellido_nombre, es_confidencial, codigo_confidencial, activo")
        .in("id", pendientes.map((p) => p.afiliadoId)),
    );
    const quien = new Map(lista.map((f) => [f.id as number, f.decidido_por_nombre as string | null]));
    return pendientes.flatMap((p) => {
      const a = afiliados.find((x) => x.id === p.afiliadoId);
      if (!a || !a.activo) return [];
      return [
        {
          ...p,
          nombre: nombreVisible({
            apellidoNombre: a.apellido_nombre as string,
            esConfidencial: a.es_confidencial as boolean,
            codigoConfidencial: a.codigo_confidencial as string | null,
          }),
          decididoPor: quien.get(p.solicitudId) ?? null,
        },
      ];
    });
  } catch (e) {
    console.error("rechazados para corregir:", e instanceof Error ? e.message : "error");
    return [];
  }
}
