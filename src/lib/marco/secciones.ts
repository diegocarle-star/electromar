// Única lista de secciones del portal. De acá salen el menú lateral y el
// título del encabezado, así una sección nueva se agrega en un solo lugar.
// Sin "server-only": la usan los componentes del navegador (menú y encabezado).
//
// OJO: esto solo decide qué se MUESTRA. Los permisos de verdad siguen en el
// servidor (exigirAdmin, puedeCargarRecibos, exigirCoberturas) y en la base (RLS).

import { TEXTOS as ACERCA } from "@/lib/acerca/textos";
import { TEXTOS as CONSULTAS } from "@/lib/consultas/textos";
import { TEXTOS as NOVEDADES } from "@/lib/novedades/textos";
import { TEXTOS as TAREAS } from "@/lib/tareas/textos";

export type NombreIcono =
  | "casa"
  | "megafono"
  | "recibo"
  | "birrete"
  | "charla"
  | "personas"
  | "bandeja"
  | "subir"
  | "usuario"
  | "tarea"
  | "coberturas"
  | "info";

export type Grupo = "Portal empleados" | "Lo mío" | "Administración" | "Herramientas" | "Cuenta";

export type Contador =
  | "respuestasNuevas"
  | "esperanRespuesta"
  | "mensajesTareas"
  | "mensajesTareasAdmin"
  | "mensajesTareasAsignadas"
  | "horasExtraMias"
  | "horasExtraAdmin"
  | "inasistenciasPendientes"
  | "vacacionesPendientes"
  | "mensajesExternos"
  | "avisosDirectos";

export type Permisos = {
  esAdmin: boolean;
  cargaRecibos: boolean;
  habilitaVencidas: boolean;
  gestionaCoberturas: boolean;
  asignaTareas: boolean;
  activo: boolean;
  // Presencia prendida para esta persona (tiene un horario asignado).
  presenciaActiva: boolean;
  veConsultasExternos?: boolean;
  // Está en algún par de Avisos directos o tiene algún aviso.
  veAvisosDirectos?: boolean;
};

export type Seccion = {
  ruta: string;
  titulo: string;
  grupo: Grupo;
  icono?: NombreIcono; // solo hace falta en las que van en el menú
  // ¿Quién la ve? Si no se cumple, no aparece en el menú.
  condicion: keyof Permisos | "todos";
  // Las que no van en el menú lateral (Mi cuenta va en el menú del avatar;
  // las herramientas se abren desde el inicio).
  enMenu: boolean;
  contador?: Contador;
};

export const SECCIONES: Seccion[] = [
  { ruta: "/", titulo: "Inicio", grupo: "Portal empleados", icono: "casa", condicion: "todos", enMenu: true },
  { ruta: "/novedades", titulo: NOVEDADES.nombre, grupo: "Portal empleados", icono: "megafono", condicion: "activo", enMenu: true },

  {
    ruta: "/tareas",
    titulo: TAREAS.misTareas,
    grupo: "Lo mío",
    icono: "tarea",
    condicion: "activo",
    enMenu: true,
    contador: "mensajesTareas",
  },
  // "Tareas que asigné" depende del permiso asigna_tareas (quien no es admin).
  {
    ruta: "/tareas/asignadas",
    titulo: TAREAS.tareasAsignadas,
    grupo: "Lo mío",
    icono: "tarea",
    condicion: "asignaTareas",
    enMenu: true,
    contador: "mensajesTareasAsignadas",
  },
  { ruta: "/recibos", titulo: "Mis recibos", grupo: "Lo mío", icono: "recibo", condicion: "activo", enMenu: true },
  { ruta: "/capacitaciones", titulo: "Capacitaciones", grupo: "Lo mío", icono: "birrete", condicion: "activo", enMenu: true },
  { ruta: "/mi-jornada", titulo: "Mi jornada", grupo: "Lo mío", icono: "usuario", condicion: "activo", enMenu: true, contador: "horasExtraMias" },
  {
    ruta: "/consultas",
    titulo: CONSULTAS.misConsultas,
    grupo: "Lo mío",
    icono: "charla",
    condicion: "activo",
    enMenu: true,
    contador: "respuestasNuevas",
  },
  {
    ruta: "/consultas-externas",
    titulo: "Consultas a externos",
    grupo: "Lo mío",
    icono: "charla",
    condicion: "veConsultasExternos",
    enMenu: true,
    contador: "mensajesExternos",
  },
  {
    ruta: "/avisos-directos",
    titulo: "Avisos directos",
    grupo: "Lo mío",
    icono: "bandeja",
    condicion: "veAvisosDirectos",
    enMenu: true,
    contador: "avisosDirectos",
  },

  { ruta: "/admin/usuarios", titulo: "Usuarios", grupo: "Administración", icono: "personas", condicion: "esAdmin", enMenu: true },
  {
    ruta: "/admin/reportes",
    titulo: CONSULTAS.nombre,
    grupo: "Administración",
    icono: "bandeja",
    condicion: "esAdmin",
    enMenu: true,
    contador: "esperanRespuesta",
  },
  {
    ruta: "/admin/tareas",
    titulo: TAREAS.nombreAdmin,
    grupo: "Administración",
    icono: "tarea",
    condicion: "esAdmin",
    enMenu: true,
    contador: "mensajesTareasAdmin",
  },
  // "Vencidas para habilitar" depende del permiso habilita_vencidas, no de ser admin.
  {
    ruta: "/tareas/vencidas",
    titulo: TAREAS.vencidasParaHabilitar,
    grupo: "Administración",
    icono: "tarea",
    condicion: "habilitaVencidas",
    enMenu: true,
  },
  // "Cargar recibos" depende del permiso carga_recibos, no de ser admin.
  { ruta: "/recibos/cargar", titulo: "Cargar recibos", grupo: "Administración", icono: "subir", condicion: "cargaRecibos", enMenu: true },
  { ruta: "/presencia", titulo: "Presencia", grupo: "Administración", icono: "personas", condicion: "esAdmin", enMenu: true },
  // Horarios (/admin/horarios) ahora vive dentro de /admin/usuarios.
  {
    ruta: "/admin/horas-extra",
    titulo: "Horas extra",
    grupo: "Administración",
    icono: "tarea",
    condicion: "esAdmin",
    enMenu: true,
    contador: "horasExtraAdmin",
  },
  {
    ruta: "/admin/inasistencias",
    titulo: "Inasistencias",
    grupo: "Administración",
    icono: "tarea",
    condicion: "esAdmin",
    enMenu: true,
    contador: "inasistenciasPendientes",
  },
  {
    ruta: "/admin/vacaciones",
    titulo: "Vacaciones",
    grupo: "Administración",
    icono: "tarea",
    condicion: "esAdmin",
    enMenu: true,
    contador: "vacacionesPendientes",
  },
  { ruta: "/admin/novedades", titulo: "Publicar novedades", grupo: "Administración", icono: "megafono", condicion: "esAdmin", enMenu: true },
  { ruta: "/admin/capacitaciones", titulo: "Armar capacitaciones", grupo: "Administración", icono: "birrete", condicion: "esAdmin", enMenu: true },

  { ruta: "/herramientas/convertidor-farmanexus", titulo: "Convertidor Farmanexus", grupo: "Herramientas", condicion: "todos", enMenu: false },
  { ruta: "/herramientas/cuadros-tarifarios", titulo: "Cuadros Tarifarios SSS", grupo: "Herramientas", condicion: "todos", enMenu: false },
  { ruta: "/herramientas/facturas", titulo: "Facturas recibidas", grupo: "Herramientas", condicion: "todos", enMenu: false },
  { ruta: "/herramientas/prestadores", titulo: "Prestadores", grupo: "Herramientas", condicion: "todos", enMenu: false },
  { ruta: "/herramientas/aranceles", titulo: "Aranceles y convenios", grupo: "Herramientas", condicion: "todos", enMenu: false },
  // "Coberturas especiales" depende del permiso gestiona_coberturas, no de ser admin.
  // Se abre desde "tus herramientas" del inicio (ver lib/herramientas-internas.ts), no desde el menú.
  { ruta: "/coberturas", titulo: "Coberturas especiales", grupo: "Herramientas", condicion: "gestionaCoberturas", enMenu: false },
  // La bandeja del médico (permiso autoriza_formularios): se abre desde la tarjeta del inicio y cada página
  // controla el permiso con exigirMedicoCoberturas(). Fuera de /coberturas: no es del área.
  { ruta: "/autorizaciones", titulo: "Autorizar formularios", grupo: "Herramientas", condicion: "activo", enMenu: false },
  // Buscador (F3 de Baltazar): se entra por la caja del encabezado, no por el menú.
  { ruta: "/buscar", titulo: "Buscar", grupo: "Portal empleados", condicion: "activo", enMenu: false },
  { ruta: "/acerca", titulo: ACERCA.titulo, grupo: "Portal empleados", icono: "info", condicion: "activo", enMenu: false },
  { ruta: "/cuenta", titulo: "Mi cuenta", grupo: "Cuenta", icono: "usuario", condicion: "todos", enMenu: false },
];

export function puedeVer(seccion: Seccion, permisos: Permisos) {
  return seccion.condicion === "todos" || Boolean(permisos[seccion.condicion]);
}

// Grupos del menú lateral, en orden. El primero va sin título.
export function gruposDelMenu(permisos: Permisos) {
  const orden: Grupo[] = ["Portal empleados", "Lo mío", "Administración"];
  return orden
    .map((grupo) => ({
      grupo,
      secciones: SECCIONES.filter((s) => s.enMenu && s.grupo === grupo && puedeVer(s, permisos)),
    }))
    .filter((g) => g.secciones.length > 0);
}

function coincide(ruta: string, pathname: string) {
  if (ruta === "/") return pathname === "/";
  return pathname === ruta || pathname.startsWith(ruta + "/");
}

// La sección de una ruta: gana la ruta más larga que coincide, así
// /recibos/cargar/5 es "Cargar recibos" y no "Mis recibos".
export function seccionDe(pathname: string): Seccion {
  let mejor = SECCIONES[0];
  for (const s of SECCIONES) {
    if (coincide(s.ruta, pathname) && s.ruta.length > mejor.ruta.length) mejor = s;
  }
  return mejor;
}

// Qué enlace del menú queda marcado. Las herramientas y Mi cuenta no están
// en el menú: las herramientas marcan "Inicio" (se abren desde ahí).
export function rutaActivaDelMenu(pathname: string): string | null {
  const s = seccionDe(pathname);
  if (s.enMenu) return s.ruta;
  return s.grupo === "Herramientas" ? "/" : null;
}
