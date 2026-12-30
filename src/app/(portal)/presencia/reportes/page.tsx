import type { Metadata } from "next";
import Link from "next/link";
import { exigirAdmin } from "@/lib/auth";
import { getHorarios } from "@/lib/horarios";
import {
  mapaHorarioEfectivo,
  materializarDiarioSiCorresponde,
  materializarHoy,
  perfilesParaReporte,
  presenciaReporte,
} from "@/lib/presencia";
import { estadoDeCelda } from "@/lib/inasistencias/dias";
import { cargarContextoPermisos } from "@/lib/permisos-horas";
import { aplicarPermisosYAvisos } from "@/lib/permisos-horas/presencia";
import { getDiasCubiertos } from "@/lib/vacaciones";
import { esFechaISO, sumarDiasISO } from "@/lib/presencia/fechas";
import {
  agregarReportePorPerfil,
  filtrarReporte,
  type FiltroReporteRapido,
  type FiltrosReporte,
} from "@/lib/presencia/materializar";
import { NOMBRE_ESTADO_VISTA } from "@/lib/presencia/textos";
import type { HorarioDelDia } from "@/lib/presencia/tipos";
import { TablaReportes, type CeldaSemanal, type FilaReporteTabla, type FilaSemanal } from "@/components/presencia/tabla-reportes";
import { hoyEnZona } from "@/lib/presencia/fechas";

export const metadata: Metadata = { title: "Reportes de presencia" };

type SearchParams = { [key: string]: string | string[] | undefined };

// /presencia/reportes (admin): histórico de presencia_diaria + filtros +
// promedios semana/mes + calendario semanal + export CSV/Excel.
// Toda página nueva arranca con exigirAdmin(). El gate diario corre antes de
// leer (spec §5); hoy se recalcula al pedir. Sin datos de afiliados; sin PII.
export default async function PresenciaReportesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await exigirAdmin();

  const query = (await searchParams) ?? {};
  const hoy = hoyEnZona(new Date());

  const queryTexto = (nombre: string): string => {
    const v = query[nombre];
    return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? "") : "";
  };
  const idPositivo = (valor: string): number | null => {
    if (!valor) return null;
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  // ---------- Filtros ----------
  let desde = queryTexto("desde");
  let hasta = queryTexto("hasta");
  if (!esFechaISO(desde)) desde = sumarDiasISO(hoy, -29);
  if (!esFechaISO(hasta)) hasta = hoy;
  if (desde > hasta) {
    desde = sumarDiasISO(hoy, -29);
    hasta = hoy;
  }

  const perfilId = queryTexto("perfil_id");
  const areaId = idPositivo(queryTexto("area_id"));
  const horarioId = idPositivo(queryTexto("horario_id"));
  const rapido = queryTexto("rapido");
  const filtroRapido: FiltroReporteRapido =
    rapido === "tarde_hoy" || rapido === "ausentes_hoy" || rapido === "fuera_horario" ? rapido : "";

  // Filtros rápidos "tarde hoy" / "ausentes hoy": recortar a hoy.
  if (filtroRapido === "tarde_hoy" || filtroRapido === "ausentes_hoy") {
    desde = hoy;
    hasta = hoy;
  }

  const filtros: FiltrosReporte = {
    desde,
    hasta,
    perfil_id: perfilId || undefined,
    area_id: areaId,
    horario_id: horarioId,
    rapido: filtroRapido,
  };

  // ---------- Gate diario + recalcular hoy ----------
  await materializarDiarioSiCorresponde();
  try {
    await materializarHoy(); // recalcular `hoy` al pedir
  } catch (error) {
    // Sin romper la página por un recalculo de hoy; solo código, nada de PII.
    const codigo =
      typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string"
        ? (error as { code: string }).code
        : "sin_codigo";
    console.error("materializarHoy:", codigo);
  }

  // Rangos de todo lo que se muestra: el filtro, los promedios (7 y 30 días hasta
  // `hasta`) y la semana del calendario (lunes a domingo, que puede ser futura).
  const semanaDesde = sumarDiasISO(hasta, -6);
  const mesDesde = sumarDiasISO(hasta, -29);
  const diaSemana = diaSemanaISODe(hasta);
  const semanaInicio = sumarDiasISO(hasta, -(diaSemana - 1));
  const diasSemana = [0, 1, 2, 3, 4, 5, 6].map((n) => sumarDiasISO(semanaInicio, n));
  const semanaFin = diasSemana[6];
  const avisosDesde = [desde, semanaDesde, mesDesde, semanaInicio].reduce((a, b) => (b < a ? b : a));
  const avisosHasta = [hasta, semanaFin].reduce((a, b) => (b > a ? b : a));

  // Los avisos de inasistencia, las vacaciones y los permisos se piden una sola vez para todo el
  // rango y se aplican a lo leído (nunca a lo guardado). Si falla, vacíos y todo se ve como antes.
  const [{ perfiles, areas }, horarios, filasLeidas, avisos, permisos] = await Promise.all([
    perfilesParaReporte(),
    getHorarios(),
    presenciaReporte(desde, hasta),
    getDiasCubiertos(avisosDesde, avisosHasta),
    cargarContextoPermisos(avisosDesde, avisosHasta),
  ]);
  // Permisos y faltas juntos: en un día con falta, el permiso no cuenta.
  const ahora = new Date();
  const filasCrudas = aplicarPermisosYAvisos(filasLeidas, permisos, avisos, ahora);

  const perfilPorId = new Map(perfiles.map((p) => [p.id, p]));
  const areaIdsPorPerfil = new Map(perfiles.map((p) => [p.id, p.area_ids]));

  // ---------- Horario efectivo por perfil+fecha (para filtros y calendario) ----------
  const filasRowIds = [...new Set(filasCrudas.map((f) => f.perfil_id))];
  const filasRowFechas = [...new Set(filasCrudas.map((f) => f.fecha))];
  const mapaFilas = await mapaHorarioEfectivo(filasRowIds, filasRowFechas);

  const filasFiltradasRaw = filtrarReporte(filasCrudas, filtros, {
    hoy,
    areaIdsPorPerfil,
    horarioPorClave: mapaFilas,
  });

  const filas: FilaReporteTabla[] = filasFiltradasRaw.map((f) => {
    const perfil = perfilPorId.get(f.perfil_id);
    return {
      perfil_id: f.perfil_id,
      perfil_nombre: f.nombre || perfil?.nombre || f.usuario || perfil?.usuario || "",
      perfil_usuario: f.usuario || perfil?.usuario || "",
      fecha: f.fecha,
      minutos_total: f.minutos_total,
      minutos_activo: f.minutos_activo,
      minutos_inactivo: f.minutos_inactivo,
      minutos_esperados: f.minutos_esperados,
      primera_vista: f.primera_vista,
      ultima_vista: f.ultima_vista,
      estado: f.estado,
      cumplimiento_pct: f.cumplimiento_pct,
      permisos: f.permisos,
      minutos_permiso: f.minutos_permiso,
    };
  });

  // ---------- Promedios por empleado: semana (7 días) y mes (30 días) ----------
  const perfilesAgregados = perfiles
    .filter((p) => !perfilId || p.id === perfilId)
    .filter((p) => areaId == null || p.area_ids.includes(areaId))
    .map((p) => ({ id: p.id, nombre: p.nombre, usuario: p.usuario }));

  const [semanaLeida, mesLeida] = await Promise.all([presenciaReporte(semanaDesde, hasta), presenciaReporte(mesDesde, hasta)]);
  const filasSemanaCrudas = aplicarPermisosYAvisos(semanaLeida, permisos, avisos, ahora);
  const filasMesCrudas = aplicarPermisosYAvisos(mesLeida, permisos, avisos, ahora);

  const idsParaSemana = perfilesAgregados.map((p) => p.id);
  const fechasSemana = listaFechas(semanaDesde, hasta);
  const fechasMes = listaFechas(mesDesde, hasta);
  const [mapaSemana, mapaMes] = await Promise.all([
    mapaHorarioEfectivo(idsParaSemana, fechasSemana),
    mapaHorarioEfectivo(idsParaSemana, fechasMes),
  ]);

  const baseFiltros: FiltrosReporte = { perfil_id: perfilId || undefined, area_id: areaId, horario_id: horarioId };
  const filasSemana = filtrarReporte(filasSemanaCrudas, { ...baseFiltros, desde: semanaDesde, hasta }, { hoy, areaIdsPorPerfil, horarioPorClave: mapaSemana });
  const filasMes = filtrarReporte(filasMesCrudas, { ...baseFiltros, desde: mesDesde, hasta }, { hoy, areaIdsPorPerfil, horarioPorClave: mapaMes });

  const promediosSemana = agregarReportePorPerfil(filasSemana, perfilesAgregados);
  const promediosMes = agregarReportePorPerfil(filasMes, perfilesAgregados);

  // ---------- Calendario semanal (lunes..domingo de la semana que contiene `hasta`) ----------
  const perfilesCalendario = perfiles
    .filter((p) => !perfilId || p.id === perfilId)
    .filter((p) => areaId == null || p.area_ids.includes(areaId));

  const filasSemanaCalendario = aplicarPermisosYAvisos(await presenciaReporte(semanaInicio, semanaFin), permisos, avisos, ahora);
  const mapaCalendario = await mapaHorarioEfectivo(
    perfilesCalendario.map((p) => p.id),
    diasSemana,
  );

  const diariaPorClave = new Map<string, (typeof filasSemanaCalendario)[number]>();
  for (const fila of filasSemanaCalendario) diariaPorClave.set(`${fila.perfil_id}|${fila.fecha}`, fila);

  const calendarioSemanal: FilaSemanal[] = perfilesCalendario.map((p) => {
    const dias: CeldaSemanal[] = diasSemana.map((fecha, indice) => {
      const clave = `${p.id}|${fecha}`;
      const horario = mapaCalendario[clave] ?? null;
      const diaria = diariaPorClave.get(clave);
      const pasaHorario = horarioId == null || (horario?.tipo === "trabaja" && horario.horario_id === horarioId);
      // Con aviso y día de trabajo se ve la etiqueta aunque todavía no haya fila (días futuros).
      const estadoClave = pasaHorario ? estadoDeCelda(null, horario?.tipo === "trabaja", p.id, fecha, avisos) : null;
      const estadoVisto = pasaHorario && diaria ? diaria.estado : estadoClave;
      return {
        fecha,
        etiqueta: `${NOMBRES_DIA[indice]} ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`,
        horario: pasaHorario ? horarioLabel(horario) : "Sin horario (filtro)",
        estado: estadoVisto ? (NOMBRE_ESTADO_VISTA[estadoVisto] ?? estadoVisto) : null,
        estadoClave: estadoVisto,
      };
    });
    return { perfil_id: p.id, perfil_nombre: p.nombre, perfil_usuario: p.usuario, dias };
  });

  // ---------- Render ----------
  return (
    <div className="pantalla-ancha">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="titulo">Reportes de presencia</h2>
          <p className="bajada">Horas reales vs. esperadas, tardanzas, ausencias, promedios y calendario. Sin datos de afiliados.</p>
        </div>
        <Link href="/presencia" className="boton-sec">
          Volver a Presencia
        </Link>
      </div>

      <form method="get" className="panel mt-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-[140px] flex-1 text-sm font-semibold">
            Desde
            <input type="date" name="desde" defaultValue={desde} className="campo mt-1" />
          </label>
          <label className="block min-w-[140px] flex-1 text-sm font-semibold">
            Hasta
            <input type="date" name="hasta" defaultValue={hasta} className="campo mt-1" />
          </label>
          <label className="block min-w-[180px] flex-[2] text-sm font-semibold">
            Persona
            <select name="perfil_id" defaultValue={perfilId} className="campo mt-1">
              <option value="">Todas</option>
              {perfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre} ({p.usuario})
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-[140px] flex-1 text-sm font-semibold">
            Área
            <select name="area_id" defaultValue={areaId ? String(areaId) : ""} className="campo mt-1">
              <option value="">Todas</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-[140px] flex-1 text-sm font-semibold">
            Horario
            <select name="horario_id" defaultValue={horarioId ? String(horarioId) : ""} className="campo mt-1">
              <option value="">Todos</option>
              {horarios.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.nombre}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="boton">
            Filtrar
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-gris">Atajos:</span>
          {ATAJOS.map((atajo) => (
            <button key={atajo.valor} type="submit" name="rapido" value={atajo.valor} className="chip-filtro" aria-pressed={filtroRapido === atajo.valor}>
              {atajo.texto}
            </button>
          ))}
          <a href="/presencia/reportes" className="enlace-accion text-sm font-semibold text-bordo">
            Limpiar
          </a>
        </div>
      </form>

      <div className="mt-6">
        <TablaReportes filas={filas} promediosSemana={promediosSemana} promediosMes={promediosMes} calendarioSemanal={calendarioSemanal} />
      </div>
    </div>
  );
}

const ATAJOS: { valor: Exclude<FiltroReporteRapido, "">; texto: string }[] = [
  { valor: "tarde_hoy", texto: "Tarde hoy" },
  { valor: "ausentes_hoy", texto: "Ausentes hoy" },
  { valor: "fuera_horario", texto: "Fuera de horario" },
];

const NOMBRES_DIA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

function diaSemanaISODe(fecha: string): number {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const wd = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay(); // 0 = domingo
  return wd === 0 ? 7 : wd;
}

function listaFechas(desde: string, hasta: string): string[] {
  const salida: string[] = [];
  let cursor = desde;
  for (let i = 0; i < 4000 && cursor <= hasta; i++) {
    salida.push(cursor);
    cursor = sumarDiasISO(cursor, 1);
  }
  return salida;
}

function horarioLabel(horario: HorarioDelDia | null): string {
  if (!horario) return "Sin horario";
  if (horario.tipo === "libre") return "Día libre";
  if (horario.tipo === "feriado") return "Feriado";
  return `${horario.entrada}–${horario.salida}`;
}
