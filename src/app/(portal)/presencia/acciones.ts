"use server";

// /presencia (admin): lista en vivo. Toda acción arranca con exigirAdmin().
// Los cálculos viven en src/lib/presencia/; acá solo se lee (RPC + tablas
// propias del portal, con RLS) y se arma `FilaViva`. Sin PII en logs; sin
// datos de afiliados. Nada acá escribe en la base.

import { exigirAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { mapaHorarioEfectivo } from "@/lib/presencia";
import { getDiasCubiertos } from "@/lib/vacaciones";
import { estadoDelAviso } from "@/lib/inasistencias/dias";
import { leerPermisosAprobados } from "@/lib/permisos-horas";
import { permisoDeHoy } from "@/lib/permisos-horas/presencia";
import type { FilaViva } from "@/lib/presencia/alertas";
import { estadoVivo } from "@/lib/presencia/estados";
import { tiempoConectadoHoyMs } from "@/lib/presencia/cortes";
import { hoyEnZona, msDe, zonedDateTimeToUtc } from "@/lib/presencia/fechas";
import type { SesionCruda } from "@/lib/presencia/tipos";

// ---------- Tipos ----------

type FilaCruda = Record<string, unknown>;

const CAMPOS_SESION =
  "id, perfil_id, started_at, ended_at, last_heartbeat_at, last_visible_at, active_seconds, inactive_seconds, ip, ciudad, provincia, pais, lat, lng, fuente";

function errorCorto(codigo: string): Error {
  return Object.assign(new Error(codigo), { code: codigo });
}

function numero(valor: unknown, defecto = 0): number {
  const n = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(n) ? n : defecto;
}

function numeroONull(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function textoONull(valor: unknown): string | null {
  return typeof valor === "string" && valor ? valor : null;
}

function fuenteSesion(valor: unknown): "gps" | "ip" | "ninguna" {
  return valor === "gps" || valor === "ip" ? valor : "ninguna";
}

function sesionCruda(s: FilaCruda): SesionCruda {
  return {
    id: numero(s.id, 0) || undefined,
    perfil_id: typeof s.perfil_id === "string" ? s.perfil_id : undefined,
    started_at: typeof s.started_at === "string" ? s.started_at : new Date(0).toISOString(),
    ended_at: typeof s.ended_at === "string" ? s.ended_at : null,
    last_heartbeat_at: typeof s.last_heartbeat_at === "string" ? s.last_heartbeat_at : null,
    last_visible_at: typeof s.last_visible_at === "string" ? s.last_visible_at : null,
    active_seconds: numero(s.active_seconds),
    inactive_seconds: numero(s.inactive_seconds),
    ip: textoONull(s.ip),
    ciudad: textoONull(s.ciudad),
    provincia: textoONull(s.provincia),
    pais: textoONull(s.pais),
    lat: numeroONull(s.lat),
    lng: numeroONull(s.lng),
    fuente: fuenteSesion(s.fuente),
  };
}

// Sesión de `presencia_lista` (columnas con prefijo `s.` aplanadas por la RPC
// como `sesion_id`, `started_at`, …); null si no hay sesión.
function sesionDePresenciaLista(f: FilaCruda): SesionCruda | null {
  if (f.sesion_id == null) return null;
  return sesionCruda({
    ...f,
    id: f.sesion_id,
    perfil_id: f.perfil_id,
  });
}

// ---------- Áreas ----------

async function areasPorPerfil(supabase: Awaited<ReturnType<typeof createClient>>, perfilIds: string[]): Promise<Map<string, string[]>> {
  const salida = new Map<string, string[]>();
  if (perfilIds.length === 0) return salida;

  const paRes = await supabase.from("perfil_areas").select("perfil_id, area_id").in("perfil_id", perfilIds);
  if (paRes.error) throw errorCorto("perfil_areas_error");
  const pares = (paRes.data ?? []) as FilaCruda[];
  if (pares.length === 0) return salida;

  const areaIds = [...new Set(pares.map((p) => numero(p.area_id, -1)).filter((n) => n > 0))];
  const areasRes = areaIds.length
    ? await supabase.from("areas").select("id, nombre").in("id", areaIds)
    : { data: [] as FilaCruda[], error: null };
  if (areasRes.error) throw errorCorto("areas_error");

  const nombreArea = new Map<number, string>();
  for (const a of (areasRes.data ?? []) as FilaCruda[]) {
    const id = numero(a.id, -1);
    if (id > 0) nombreArea.set(id, typeof a.nombre === "string" ? a.nombre : "");
  }

  for (const pa of pares) {
    const perfilId = typeof pa.perfil_id === "string" ? pa.perfil_id : null;
    const areaId = numero(pa.area_id, -1);
    if (!perfilId || areaId <= 0) continue;
    const nombre = nombreArea.get(areaId);
    if (!nombre) continue;
    const lista = salida.get(perfilId) ?? [];
    lista.push(nombre);
    salida.set(perfilId, lista);
  }
  for (const lista of salida.values()) lista.sort((a, b) => a.localeCompare(b));
  return salida;
}

// ---------- Sesiones de hoy ----------

function inicioDeHoyIso(hoy: string): string {
  const ms = zonedDateTimeToUtc(hoy, "00:00");
  return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(0).toISOString();
}

async function sesionesDeHoy(
  supabase: Awaited<ReturnType<typeof createClient>>,
  perfilIds: string[],
  hoy: string,
): Promise<Map<string, SesionCruda[]>> {
  const salida = new Map<string, SesionCruda[]>();
  if (perfilIds.length === 0) return salida;

  const { data, error } = await supabase
    .from("presencia_sesiones")
    .select(CAMPOS_SESION)
    .in("perfil_id", perfilIds)
    .gte("started_at", inicioDeHoyIso(hoy));
  if (error) throw errorCorto("presencia_sesiones_error");

  for (const s of (data ?? []) as FilaCruda[]) {
    const perfilId = typeof s.perfil_id === "string" ? s.perfil_id : null;
    if (!perfilId) continue;
    const lista = salida.get(perfilId) ?? [];
    lista.push(sesionCruda(s));
    salida.set(perfilId, lista);
  }
  return salida;
}

// ---------- Tiempo conectado hoy + hora de conexión ----------

function sesionRelevante(sesionesHoy: SesionCruda[]): SesionCruda | null {
  const abierta = sesionesHoy.find((s) => s.ended_at == null);
  if (abierta) return abierta;
  if (sesionesHoy.length > 0) {
    const ordenadas = [...sesionesHoy].sort((a, b) => msDe(b.started_at) - msDe(a.started_at));
    return ordenadas[0] ?? null;
  }
  // Sin sesiones de hoy no hay "hora de conexión": la última puede ser de ayer.
  return null;
}

// ---------- listaViva ----------

export type FilaVivaLista = FilaViva;

async function listaViva(): Promise<FilaViva[]> {
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("presencia_lista");
  if (error) throw errorCorto("presencia_lista_error");
  const crudas = (data ?? []) as FilaCruda[];

  const perfilIds = [...new Set(crudas.map((f) => (typeof f.perfil_id === "string" ? f.perfil_id : "")).filter(Boolean))];
  const ahora = new Date();
  const hoy = hoyEnZona(ahora);

  // Los avisos, vacaciones y permisos de hoy se piden una vez por refresco. Si la lectura
  // falla, vacíos y la lista se ve como siempre.
  const [horariosMap, areas, sesionesHoy, avisosHoy, permisos] = await Promise.all([
    mapaHorarioEfectivo(perfilIds, [hoy]),
    areasPorPerfil(supabase, perfilIds),
    sesionesDeHoy(supabase, perfilIds, hoy),
    getDiasCubiertos(hoy, hoy),
    leerPermisosAprobados(hoy, hoy),
  ]);

  const salida: FilaViva[] = [];
  for (const f of crudas) {
    const perfilId = typeof f.perfil_id === "string" ? f.perfil_id : "";
    if (!perfilId) continue;

    const sesionLista = sesionDePresenciaLista(f);
    const sesionesPropias = sesionesHoy.get(perfilId) ?? [];
    const horarioHoy = horariosMap[`${perfilId}|${hoy}`] ?? null;

    const estado = estadoVivo({ sesion: sesionLista, ahora, horarioHoy });

    const nombreUsuario = typeof f.usuario === "string" ? f.usuario : "";
    const nombre = (typeof f.nombre === "string" && f.nombre.trim()) || nombreUsuario || perfilId;

    const relevante = sesionRelevante(sesionesPropias);
    const areasNombres = areas.get(perfilId) ?? [];

    salida.push({
      perfil_id: perfilId,
      nombre,
      usuario: nombreUsuario,
      area: areasNombres.length ? areasNombres.join(" · ") : null,
      estado,
      // Igual que al superponer días: solo si hoy es un día de trabajo.
      aviso_hoy: horarioHoy?.tipo === "trabaja" ? estadoDelAviso(perfilId, hoy, avisosHoy) : null,
      permiso_hoy: horarioHoy?.tipo === "trabaja" ? permisoDeHoy(perfilId, permisos, ahora) : null,
      horario: horarioHoy,
      sesion: sesionLista,
      sesiones: sesionesPropias,
      conexion_en: relevante?.started_at ?? null,
      tiempo_conectado_ms: tiempoConectadoHoyMs(sesionesPropias, hoy, ahora),
    });
  }

  return salida;
}

// Server Action de polling (30–60 s desde el cliente). Re-verifica admin.
export async function refrescarLista(): Promise<FilaViva[]> {
  await exigirAdmin();
  return listaViva();
}
