import "server-only";
import { cache } from "react";
import { getUsuarioActual } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getDiasInasistencia } from "@/lib/inasistencias";
import type { AvisoDias } from "@/lib/inasistencias/tipos";
import { hoyEnZona } from "@/lib/presencia/fechas";
import { leerTodasLasFilas, type RespuestaPagina } from "@/lib/presencia/paginar";
import {
  SIN_AVISOS_VACACIONES,
  avisosPropiosVacaciones,
  limiteAvisoVacaciones,
  type AvisoVacaciones,
  type AvisosVacaciones,
} from "@/lib/vacaciones/avisos";
import { anioDeVacaciones } from "@/lib/vacaciones/calculo";
import {
  ANIO_MINIMO,
  ESTADOS_PEDIDO,
  type AjusteVacaciones,
  type DetallePersonaVacaciones,
  type EstadoPedido,
  type FiltrosVacaciones,
  type MisVacaciones,
  type PedidoVacaciones,
  type PendienteVacaciones,
  type PersonaVacaciones,
  type SaldoVacaciones,
} from "@/lib/vacaciones/tipos";

// Lecturas de Vacaciones (server-only, siempre con la sesión de quien mira: RLS y
// las RPC dejan al dueño activo lo suyo y a los admins todo). Si una lectura de
// pantalla falla, LANZA: nunca un saldo o una lista vacía falsos. A los logs van
// solo códigos (ni nombres, ni fechas, ni motivos).

const COLUMNAS =
  "id, perfil_id, anio, desde, hasta, dias, observaciones, estado, cargado_por, cargado_por_nombre, resuelto_por_nombre, resuelto_en, motivo_resolucion, creado_en";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Cliente = Awaited<ReturnType<typeof createClient>>;

type FilaPedido = {
  id: number | string;
  perfil_id: string;
  anio: number;
  desde: string;
  hasta: string;
  dias: number;
  observaciones: string | null;
  estado: string;
  cargado_por: string;
  cargado_por_nombre: string;
  resuelto_por_nombre: string | null;
  resuelto_en: string | null;
  motivo_resolucion: string | null;
  creado_en: string;
};

type FilaSaldo = {
  perfil_id: string;
  fecha_ingreso: string | null;
  corresponden: number | null;
  trabajados: number | null;
  trabajados_a_mano: boolean | null;
  ajustes: number;
  aprobados: number;
  pendientes: number;
  disponible: number | null;
  convenio: boolean | null;
  domingos: number | null;
};

type FilaAjuste = { id: number | string; anio: number; dias: number; motivo: string; autor_nombre: string; creado_en: string };
type FilaPerfil = { id: string; usuario: string; nombre: string | null };
type FilaRango = { perfil_id: string; desde: string; hasta: string };

const fecha = (valor: string) => String(valor).slice(0, 10);
// null sigue siendo null: Number(null) daría 0 y mostraría un saldo falso.
const numeroONulo = (valor: number | null | undefined) => (valor == null ? null : Number(valor));

function codigoDe(error: unknown): string {
  const codigo = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : null;
  return typeof codigo === "string" && codigo ? codigo : "sin código";
}

// Todas las filas (PostgREST corta cada respuesta en 1000). El código de la base
// se loguea y se lanza uno genérico.
async function leer<T>(que: string, pedirPagina: (desde: number, hasta: number) => PromiseLike<RespuestaPagina>): Promise<T[]> {
  let codigo = "sin código";
  try {
    return await leerTodasLasFilas<T>(async (desde, hasta) => {
      const respuesta = await pedirPagina(desde, hasta);
      if (respuesta.error) codigo = codigoDe(respuesta.error);
      return respuesta;
    }, "vacaciones_lectura");
  } catch {
    console.error(`vacaciones: ${que} falló:`, codigo);
    throw new Error("vacaciones_lectura");
  }
}

const aSaldo = (f: FilaSaldo, anio: number): SaldoVacaciones => ({
  perfilId: f.perfil_id,
  anio,
  fechaIngreso: f.fecha_ingreso == null ? null : fecha(f.fecha_ingreso),
  corresponden: numeroONulo(f.corresponden),
  trabajados: numeroONulo(f.trabajados),
  trabajadosAMano: Boolean(f.trabajados_a_mano),
  ajustes: Number(f.ajustes),
  aprobados: Number(f.aprobados),
  pendientes: Number(f.pendientes),
  disponible: numeroONulo(f.disponible),
  convenio: Boolean(f.convenio),
  domingos: Number(f.domingos ?? 0),
});

const aPedido = (f: FilaPedido, nombres: ReadonlyMap<string, string>): PedidoVacaciones => ({
  id: Number(f.id),
  perfilId: f.perfil_id,
  perfilNombre: nombres.get(f.perfil_id) ?? null,
  anio: Number(f.anio),
  desde: fecha(f.desde),
  hasta: fecha(f.hasta),
  dias: Number(f.dias),
  observaciones: f.observaciones,
  estado: f.estado as EstadoPedido,
  cargadoPorNombre: f.cargado_por_nombre,
  cargadoPorOtro: f.cargado_por !== f.perfil_id,
  resueltoPorNombre: f.resuelto_por_nombre,
  resueltoEn: f.resuelto_en,
  motivoResolucion: f.motivo_resolucion,
  creadoEn: f.creado_en,
});

const aAjuste = (f: FilaAjuste): AjusteVacaciones => ({
  id: Number(f.id),
  anio: Number(f.anio),
  dias: Number(f.dias),
  motivo: f.motivo,
  autorNombre: f.autor_nombre,
  creadoEn: f.creado_en,
});

// Saldos de un año. Sin `perfilId`, un admin recibe todos los internos activos.
async function resumen(supabase: Cliente, anio: number, perfilId: string | null): Promise<SaldoVacaciones[]> {
  const filas = await leer<FilaSaldo>("resumen", (desde, hasta) =>
    supabase.rpc("vacaciones_resumen", { p_anio: anio, p_perfil: perfilId }).order("perfil_id").range(desde, hasta),
  );
  return filas.map((f) => aSaldo(f, anio));
}

async function nombresDePerfiles(supabase: Cliente): Promise<Map<string, string>> {
  const filas = await leer<FilaPerfil>("perfiles", (desde, hasta) =>
    supabase.from("perfiles").select("id, usuario, nombre").order("id").range(desde, hasta),
  );
  return new Map(filas.map((p) => [p.id, p.nombre || p.usuario]));
}

// El período en curso y el siguiente (los pedidos, todos: es el historial).
export async function getMisVacaciones(perfilId: string): Promise<MisVacaciones> {
  if (!UUID.test(perfilId)) throw new Error("vacaciones_lectura");
  const supabase = await createClient();
  const actual = anioDeVacaciones(hoyEnZona(new Date()));
  const anios = [actual, actual + 1].filter((a) => a >= ANIO_MINIMO);

  const [saldos, pedidos, ajustes] = await Promise.all([
    Promise.all(anios.map((anio) => resumen(supabase, anio, perfilId))),
    leer<FilaPedido>("pedidos", (desde, hasta) =>
      supabase
        .from("vacaciones_pedidos")
        .select(COLUMNAS)
        .eq("perfil_id", perfilId)
        .order("desde", { ascending: false })
        .order("id", { ascending: false })
        .range(desde, hasta),
    ),
    leer<FilaAjuste>("ajustes", (desde, hasta) =>
      supabase
        .from("vacaciones_ajustes")
        .select("id, anio, dias, motivo, autor_nombre, creado_en")
        .eq("perfil_id", perfilId)
        .in("anio", anios)
        .order("creado_en")
        .order("id")
        .range(desde, hasta),
    ),
  ]);
  const nombres = new Map<string, string>();
  return { saldos: saldos.flat(), pedidos: pedidos.map((f) => aPedido(f, nombres)), ajustes: ajustes.map(aAjuste) };
}

const sePisan = (a: { desde: string; hasta: string }, b: { desde: string; hasta: string }) => a.desde <= b.hasta && a.hasta >= b.desde;

async function areasDeCadaUno(supabase: Cliente): Promise<Map<string, Set<number>>> {
  const filas = await leer<{ perfil_id: string; area_id: number }>("perfil_areas", (desde, hasta) =>
    supabase.from("perfil_areas").select("perfil_id, area_id").order("perfil_id").order("area_id").range(desde, hasta),
  );
  const salida = new Map<string, Set<number>>();
  for (const f of filas) salida.set(f.perfil_id, (salida.get(f.perfil_id) ?? new Set()).add(Number(f.area_id)));
  return salida;
}

// Los pedidos sin resolver (también el propio, que la pantalla muestra sin
// botones), con lo que hace falta para decidir.
export async function getPendientesVacaciones(): Promise<PendienteVacaciones[]> {
  const supabase = await createClient();
  const filas = await leer<FilaPedido>("pendientes", (desde, hasta) =>
    supabase.from("vacaciones_pedidos").select(COLUMNAS).eq("estado", "pendiente").order("creado_en").order("id").range(desde, hasta),
  );
  if (filas.length === 0) return [];

  const desdeMin = filas.map((f) => fecha(f.desde)).reduce((a, b) => (b < a ? b : a));
  const hastaMax = filas.map((f) => fecha(f.hasta)).reduce((a, b) => (b > a ? b : a));
  const anios = [...new Set(filas.map((f) => Number(f.anio)))];
  const enElRango = (rpc: "vacaciones_dias" | "inasistencias_dias") =>
    leer<FilaRango>(rpc, (desde, hasta) => {
      const consulta = supabase.rpc(rpc, { p_desde: desdeMin, p_hasta: hastaMax }).order("desde").order("perfil_id").order("hasta");
      // Solo inasistencias tiene estado: desempata como getDiasInasistencia.
      return (rpc === "inasistencias_dias" ? consulta.order("estado") : consulta).range(desde, hasta);
    });

  const [nombres, areas, saldos, vacaciones, inasistencias] = await Promise.all([
    nombresDePerfiles(supabase),
    areasDeCadaUno(supabase),
    Promise.all(anios.map((anio) => resumen(supabase, anio, null))),
    enElRango("vacaciones_dias"),
    // No se usa getDiasInasistencia: ahí un error da [] y acá sería "sin cruce".
    enElRango("inasistencias_dias"),
  ]);
  const saldoDe = new Map(saldos.flat().map((s) => [`${s.perfilId}|${s.anio}`, s]));
  // El resumen trae solo internos activos; vacaciones_dias también devuelve a quien ya no está.
  const vigentes = new Set(saldos.flat().map((s) => s.perfilId));

  return filas.map((f) => {
    const pedido = aPedido(f, nombres);
    const propias = areas.get(pedido.perfilId) ?? new Set<number>();
    const comparteArea = (id: string) => [...(areas.get(id) ?? [])].some((a) => propias.has(a));
    return {
      ...pedido,
      saldo: saldoDe.get(`${pedido.perfilId}|${pedido.anio}`) ?? null,
      mismasAreas: vacaciones
        .map((v) => ({ id: v.perfil_id, desde: fecha(v.desde), hasta: fecha(v.hasta) }))
        .filter((v) => v.id !== pedido.perfilId && vigentes.has(v.id) && sePisan(v, pedido) && comparteArea(v.id))
        .map((v) => ({ nombre: nombres.get(v.id) ?? "", desde: v.desde, hasta: v.hasta }))
        .sort((a, b) => a.desde.localeCompare(b.desde) || a.nombre.localeCompare(b.nombre, "es")),
      cruzaInasistencia: inasistencias.some(
        (i) => i.perfil_id === pedido.perfilId && sePisan({ desde: fecha(i.desde), hasta: fecha(i.hasta) }, pedido),
      ),
    };
  });
}

// Todos los internos activos con su saldo: primero quienes no tienen fecha de ingreso.
export async function getPersonasVacaciones(anio: number): Promise<PersonaVacaciones[]> {
  const supabase = await createClient();
  const [saldos, nombres] = await Promise.all([resumen(supabase, anio, null), nombresDePerfiles(supabase)]);
  return saldos
    .map((saldo) => ({ perfilId: saldo.perfilId, nombre: nombres.get(saldo.perfilId) ?? "", saldo }))
    .sort((a, b) => Number(a.saldo.fechaIngreso !== null) - Number(b.saldo.fechaIngreso !== null) || a.nombre.localeCompare(b.nombre, "es"));
}

// null: no existe esa persona.
export async function getPersonaVacaciones(perfilId: string, anio: number): Promise<DetallePersonaVacaciones | null> {
  if (!UUID.test(perfilId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("perfiles").select("id, usuario, nombre").eq("id", perfilId).maybeSingle();
  if (error) {
    console.error("vacaciones: persona falló:", codigoDe(error));
    throw new Error("vacaciones_lectura");
  }
  if (!data) return null;
  const persona = data as FilaPerfil;
  const nombre = persona.nombre || persona.usuario;

  const [saldos, pedidos, ajustes] = await Promise.all([
    resumen(supabase, anio, perfilId),
    leer<FilaPedido>("pedidos", (desde, hasta) =>
      supabase
        .from("vacaciones_pedidos")
        .select(COLUMNAS)
        .eq("perfil_id", perfilId)
        .eq("anio", anio)
        .order("desde", { ascending: false })
        .order("id", { ascending: false })
        .range(desde, hasta),
    ),
    leer<FilaAjuste>("ajustes", (desde, hasta) =>
      supabase
        .from("vacaciones_ajustes")
        .select("id, anio, dias, motivo, autor_nombre, creado_en")
        .eq("perfil_id", perfilId)
        .eq("anio", anio)
        .order("creado_en")
        .order("id")
        .range(desde, hasta),
    ),
  ]);
  const nombres = new Map([[perfilId, nombre]]);
  return {
    perfilId,
    nombre,
    saldo: saldos[0] ?? null,
    pedidos: pedidos.map((f) => aPedido(f, nombres)),
    ajustes: ajustes.map(aAjuste),
  };
}

// Los filtros que no se reconocen se ignoran.
export async function getHistorialVacaciones(filtros: FiltrosVacaciones = {}): Promise<PedidoVacaciones[]> {
  const supabase = await createClient();
  const { persona, anio, estado } = filtros;
  const [filas, nombres] = await Promise.all([
    leer<FilaPedido>("historial", (desde, hasta) => {
      let consulta = supabase.from("vacaciones_pedidos").select(COLUMNAS);
      if (persona && UUID.test(persona)) consulta = consulta.eq("perfil_id", persona);
      if (Number.isInteger(anio)) consulta = consulta.eq("anio", anio as number);
      if (estado && ESTADOS_PEDIDO.includes(estado)) consulta = consulta.eq("estado", estado);
      return consulta.order("desde", { ascending: false }).order("id", { ascending: false }).range(desde, hasta);
    }),
    nombresDePerfiles(supabase),
  ]);
  return filas.map((f) => aPedido(f, nombres));
}

// Pendientes de otros (lo propio lo resuelve otro administrador). 0 si falla.
export const contarVacacionesPendientes = cache(async (): Promise<number> => {
  const usuario = await getUsuarioActual();
  if (!usuario.esAdmin) return 0;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("vacaciones_pedidos")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente")
    .neq("perfil_id", usuario.id);
  if (error) {
    console.error("contarVacacionesPendientes:", codigoDe(error));
    return 0;
  }
  return count ?? 0;
});

// "Notificaciones del día": a un administrador, cuántos pedidos de otros hay por
// resolver; al dueño, lo resuelto o cargado en los últimos 7 días.
export async function avisosDeVacaciones(usuarioId: string, esAdmin: boolean, ahora: Date): Promise<AvisosVacaciones> {
  const [pendientesAdmin, propios] = await Promise.all([
    esAdmin ? contarVacacionesPendientes() : 0,
    leerAvisosPropios(usuarioId, ahora).catch((error: unknown): AvisoVacaciones[] => {
      console.error("avisosDeVacaciones:", codigoDe(error));
      return SIN_AVISOS_VACACIONES.propios;
    }),
  ]);
  return { pendientesAdmin, propios };
}

async function leerAvisosPropios(usuarioId: string, ahora: Date): Promise<AvisoVacaciones[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vacaciones_pedidos")
    .select("id, estado, desde, hasta, resuelto_en, cargado_por")
    .eq("perfil_id", usuarioId)
    .gte("resuelto_en", limiteAvisoVacaciones(ahora))
    .order("resuelto_en", { ascending: false })
    .limit(100);
  if (error) throw error;
  const filas = (data ?? []) as Pick<FilaPedido, "id" | "estado" | "desde" | "hasta" | "resuelto_en" | "cargado_por">[];
  return avisosPropiosVacaciones(
    filas.map((f) => ({
      id: Number(f.id),
      estado: f.estado as EstadoPedido,
      desde: fecha(f.desde),
      hasta: fecha(f.hasta),
      resueltoEn: f.resuelto_en,
      cargadoPorOtro: f.cargado_por !== usuarioId,
    })),
    ahora,
  );
}

// Para Presencia: lo que cubre días (inasistencias y vacaciones aprobadas). Si
// fallan las vacaciones quedan las inasistencias, y al revés.
export async function getDiasCubiertos(desde: string, hasta: string): Promise<AvisoDias[]> {
  const [inasistencias, vacaciones] = await Promise.all([getDiasInasistencia(desde, hasta), getDiasVacaciones(desde, hasta)]);
  return [...inasistencias, ...vacaciones];
}

async function getDiasVacaciones(desde: string, hasta: string): Promise<AvisoDias[]> {
  try {
    const supabase = await createClient();
    const filas = await leer<FilaRango>("dias", (primera, ultima) =>
      supabase.rpc("vacaciones_dias", { p_desde: desde, p_hasta: hasta }).order("desde").order("perfil_id").order("hasta").range(primera, ultima),
    );
    return filas.map((f) => ({ perfil_id: f.perfil_id, desde: fecha(f.desde), hasta: fecha(f.hasta), estado: "vacaciones" }));
  } catch {
    return []; // `leer` ya logueó el código
  }
}
