// Funciones puras del módulo Horas extra. Sin "server-only" ni imports "@/"
// para poder probarlas directo en Node (pruebas/horas-extra).

import { diasDelMes, esBisiesto, fechaCorta, partes } from "../novedades/fechas";
import type { LadoChat } from "../chat/visto";
import type {
  EstadoHoraExtra,
  HoraExtra,
  RegistroUsuarioHorasExtra,
  ResumenPersonalHorasExtra,
  TipoDiaHoraExtra,
} from "./tipos";
import { ESTADO_ETIQUETA } from "./textos";

export const LIMITES_HORAS_EXTRA = {
  minDuracionMin: 15,
  maxDuracionMin: 960,
  tareaMin: 3,
  tareaMax: 500,
  solicitadoMax: 120,
  obsMax: 1000,
  motivoMax: 500,
  rendicionMin: 5,
  rendicionMax: 2000,
} as const;

export const limpiarTexto = (texto: string) => texto.replace(/^\s+|\s+$/, "").replace(/\s+$/, "");
export const largoTexto = (texto: string) => [...texto].length;

function parsearHoraMinutos(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const seg = m[3] ? Number(m[3]) : 0;
  if (h < 0 || h > 23 || min < 0 || min > 59 || seg !== 0) return null;
  return h * 60 + min;
}

export function formatoHoraCorta(hhmm: string): string {
  const m = /^(\d{2}:\d{2})/.exec(hhmm.trim());
  return m ? m[1] : hhmm;
}

export function calcularFranja(
  horaDesde: string,
  horaHasta: string,
): { cruzaMedianoche: boolean; duracionMin: number; valida: boolean } {
  const ini = parsearHoraMinutos(horaDesde);
  const fin = parsearHoraMinutos(horaHasta);
  if (ini === null || fin === null) {
    return { cruzaMedianoche: false, duracionMin: 0, valida: false };
  }
  const cruzaMedianoche = fin <= ini;
  const duracionMin = cruzaMedianoche ? 1440 - ini + fin : fin - ini;
  const valida = duracionMin >= LIMITES_HORAS_EXTRA.minDuracionMin && duracionMin <= LIMITES_HORAS_EXTRA.maxDuracionMin;
  return { cruzaMedianoche, duracionMin, valida };
}

export function formatoDuracionMin(minutos: number): string {
  const total = Math.max(0, Math.round(minutos));
  if (total === 0) return "0 h";
  const hs = Math.floor(total / 60);
  const min = total % 60;
  if (hs === 0) return `${min} min`;
  if (min === 0) return `${hs} h`;
  return `${hs} h ${min} min`;
}

export function horasDecimal(minutos: number): number {
  return Math.round((minutos / 60) * 100) / 100;
}

export function esRetroactiva(fechaISO: string, hoyAR: string): boolean {
  return fechaISO < hoyAR;
}

// Clasifica una fecha YYYY-MM-DD como día hábil o fin de semana / feriado.
// Usa Date.UTC para que nunca dependa del huso horario de ejecución.
export function tipoDiaFecha(fechaISO: string, feriados: ReadonlySet<string>): TipoDiaHoraExtra {
  if (feriados.has(fechaISO)) return "finde_feriado";
  const { anio, mes, dia } = partes(fechaISO);
  const diaSemana = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
  return diaSemana === 0 || diaSemana === 6 ? "finde_feriado" : "habil";
}

export function rangoMesActualAR(hoyAR: string): { desde: string; hasta: string } {
  const { anio, mes } = partes(hoyAR);
  const ultimo = mes === 2 ? (esBisiesto(anio) ? 29 : 28) : diasDelMes(mes);
  const mm = String(mes).padStart(2, "0");
  const dd = String(ultimo).padStart(2, "0");
  return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${dd}` };
}

export function tieneMensajeNuevoHoraExtra(
  he: Pick<HoraExtra, "ultimoMensajeEn" | "ultimoMensajeDe" | "vistoPorUsuarioEn" | "vistoPorAdminEn">,
  lado: "usuario" | "admin",
): boolean {
  if (!he.ultimoMensajeEn) return false;
  const esperado = lado === "usuario" ? "admin" : "usuario";
  if (he.ultimoMensajeDe !== esperado) return false;
  const visto = lado === "usuario" ? he.vistoPorUsuarioEn : he.vistoPorAdminEn;
  if (!visto) return true;
  return Date.parse(he.ultimoMensajeEn) > Date.parse(visto);
}

export function ladoDeHoraExtra(
  he: Pick<HoraExtra, "perfilId">,
  quien: { id: string; esAdmin: boolean },
): LadoChat | null {
  if (he.perfilId === quien.id) return "empleado";
  return quien.esAdmin ? "admin" : null;
}

const PRIORIDAD_MIA: Record<EstadoHoraExtra, number> = {
  aprobada: 0,
  pendiente: 1,
  rendida: 2,
  rechazada: 2,
  anulada: 2,
  cancelada: 2,
};

export function ordenarMisHorasExtra(lista: readonly HoraExtra[]): HoraExtra[] {
  return [...lista].sort((a, b) => {
    const pa = PRIORIDAD_MIA[a.estado];
    const pb = PRIORIDAD_MIA[b.estado];
    if (pa !== pb) return pa - pb;
    return b.fecha.localeCompare(a.fecha) || b.id - a.id;
  });
}

export function resumenPersonalHorasExtra(
  lista: readonly HoraExtra[],
  desde: string,
  hasta: string,
): ResumenPersonalHorasExtra {
  const res: ResumenPersonalHorasExtra = {
    rendidasMin: 0,
    aprobadasSinRendirMin: 0,
    pendientesMin: 0,
    cantidadPendientesRendir: 0,
    cantidadPendientes: 0,
  };
  for (const h of lista) {
    if (h.fecha < desde || h.fecha > hasta) continue;
    if (h.estado === "rendida") {
      res.rendidasMin += h.duracionMin;
    } else if (h.estado === "aprobada") {
      res.aprobadasSinRendirMin += h.duracionMin;
      res.cantidadPendientesRendir++;
    } else if (h.estado === "pendiente") {
      res.pendientesMin += h.duracionMin;
      res.cantidadPendientes++;
    }
  }
  return res;
}

export function registroPorUsuarioHorasExtra(
  lista: readonly HoraExtra[],
  feriados: ReadonlySet<string>,
  opciones?: { desde?: string; hasta?: string },
): RegistroUsuarioHorasExtra[] {
  const desde = opciones?.desde ?? "";
  const hasta = opciones?.hasta ?? "";
  const mapa = new Map<string, RegistroUsuarioHorasExtra>();

  for (const h of lista) {
    if (desde && h.fecha < desde) continue;
    if (hasta && h.fecha > hasta) continue;

    let item = mapa.get(h.perfilId);
    if (!item) {
      item = {
        perfilId: h.perfilId,
        nombre: h.autorNombre?.trim() || "Usuario",
        rendidasMin: 0,
        rendidasHabilMin: 0,
        rendidasFindeFeriadoMin: 0,
        cantRendidas: 0,
        aprobadasSinRendirMin: 0,
        cantAprobadasSinRendir: 0,
        pendientesMin: 0,
        cantPendientes: 0,
        rechazadasMin: 0,
        cantRechazadas: 0,
        anuladasCant: 0,
        canceladasCant: 0,
      };
      mapa.set(h.perfilId, item);
    }

    if (h.estado === "rendida") {
      item.rendidasMin += h.duracionMin;
      item.cantRendidas++;
      if (tipoDiaFecha(h.fecha, feriados) === "finde_feriado") {
        item.rendidasFindeFeriadoMin += h.duracionMin;
      } else {
        item.rendidasHabilMin += h.duracionMin;
      }
    } else if (h.estado === "aprobada") {
      item.aprobadasSinRendirMin += h.duracionMin;
      item.cantAprobadasSinRendir++;
    } else if (h.estado === "pendiente") {
      item.pendientesMin += h.duracionMin;
      item.cantPendientes++;
    } else if (h.estado === "rechazada") {
      item.rechazadasMin += h.duracionMin;
      item.cantRechazadas++;
    } else if (h.estado === "anulada") {
      item.anuladasCant++;
    } else if (h.estado === "cancelada") {
      item.canceladasCant++;
    }
  }

  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

function fechaHoraARTexto(iso: string | null): string {
  if (!iso) return "";
  const f = new Date(iso);
  if (Number.isNaN(f.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(f);
}

export function armarFilasExcelHorasExtra(
  lista: readonly HoraExtra[],
  feriados: ReadonlySet<string>,
  desde: string,
  hasta: string,
): {
  resumen: Record<string, string | number>[];
  detalle: Record<string, string | number>[];
} {
  const porUsuario = registroPorUsuarioHorasExtra(lista, feriados, { desde, hasta });

  const resumen = porUsuario.map((u) => ({
    Usuario: u.nombre,
    "Rendidas (hs)": horasDecimal(u.rendidasMin),
    "Rendidas hábil (hs)": horasDecimal(u.rendidasHabilMin),
    "Rendidas finde/feriado (hs)": horasDecimal(u.rendidasFindeFeriadoMin),
    "Aprobadas sin rendir (hs)": horasDecimal(u.aprobadasSinRendirMin),
    "Pendientes (hs)": horasDecimal(u.pendientesMin),
    "Cant. rendidas": u.cantRendidas,
    "Cant. aprobadas sin rendir": u.cantAprobadasSinRendir,
    "Cant. pendientes": u.cantPendientes,
    "Cant. rechazadas": u.cantRechazadas,
  }));

  const filtradas = lista
    .filter((h) => (!desde || h.fecha >= desde) && (!hasta || h.fecha <= hasta))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);

  const detalle = filtradas.map((h) => ({
    Fecha: fechaCorta(h.fecha),
    "Tipo de día": tipoDiaFecha(h.fecha, feriados) === "finde_feriado" ? "Fin de semana / Feriado" : "Hábil",
    Usuario: h.autorNombre?.trim() || "Usuario",
    "Hora desde": formatoHoraCorta(h.horaDesde),
    "Hora hasta": formatoHoraCorta(h.horaHasta),
    "Cruza medianoche": h.cruzaMedianoche ? "Sí" : "No",
    "Duración (hs)": horasDecimal(h.duracionMin),
    Estado: ESTADO_ETIQUETA[h.estado],
    Retroactiva: h.retroactiva ? "Sí" : "No",
    Tarea: h.tarea,
    "Aprobó / Rechazó": h.resueltoPorNombre ?? "",
    "Motivo resolución": h.motivoResolucion ?? "",
    "Lo realizado (rendición)": h.rendicionTexto ?? "",
    "Rendida el": fechaHoraARTexto(h.rendidaEn),
  }));

  return { resumen, detalle };
}

export function validarPedidoCliente(datos: {
  fecha: string;
  horaDesde: string;
  horaHasta: string;
  tarea: string;
}): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha)) {
    return "Elegí el día de las horas extra.";
  }
  const franja = calcularFranja(datos.horaDesde, datos.horaHasta);
  if (!franja.valida) {
    return "Elegí un horario válido (duración mínima 15 min, máxima 16 horas).";
  }
  const tarea = limpiarTexto(datos.tarea);
  if (largoTexto(tarea) < LIMITES_HORAS_EXTRA.tareaMin) {
    return "Contá la tarea o motivo (mínimo 3 caracteres).";
  }
  if (largoTexto(tarea) > LIMITES_HORAS_EXTRA.tareaMax) {
    return "La tarea es muy larga (máximo 500 caracteres).";
  }
  return null;
}

export function validarRendicionCliente(texto: string): string | null {
  const limpio = limpiarTexto(texto);
  if (largoTexto(limpio) < LIMITES_HORAS_EXTRA.rendicionMin) {
    return "Contá lo que hiciste realmente (mínimo 5 caracteres).";
  }
  if (largoTexto(limpio) > LIMITES_HORAS_EXTRA.rendicionMax) {
    return "La descripción es muy larga (máximo 2000 caracteres).";
  }
  return null;
}

export function validarMotivoCliente(texto: string): string | null {
  const limpio = limpiarTexto(texto);
  if (largoTexto(limpio) === 0) return "Contá el motivo.";
  if (largoTexto(limpio) > LIMITES_HORAS_EXTRA.motivoMax) return "El motivo es muy largo (máximo 500 caracteres).";
  return null;
}
