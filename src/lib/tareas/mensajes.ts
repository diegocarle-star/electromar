// Funciones puras del chat de una tarea (sin base ni red), probadas en
// pruebas/tareas. Sin "server-only": las usan también los componentes.
import type { AdjuntoChat, MensajeChat } from "@/lib/chat/tipos";
import type { LadoChat } from "@/lib/chat/visto";

// Los dos lados de una tarea: el "empleado" es la persona asignada (aunque
// sea admin: en su propia tarea mira como asignado) y el "admin" es cualquier
// admin que NO es el asignado. Coincide con `de_admin` de la base.
export type ChatDeTarea = {
  ultimoMensajeDe: "asignado" | "admin" | null;
  ultimoMensajeEn: string | null;
  vistoPorAsignadoEn: string | null;
  vistoPorAdminEn: string | null;
  // Quien asignó la tarea sin ser admin (permiso "Puede asignar tareas"): escribe
  // del lado "admin" pero tiene su propia marca de "visto". Opcional: los datos
  // viejos no la traen y cuentan como sin abrir.
  vistoPorAsignadorEn?: string | null;
};

// Los lados desde los que se mira un chat: el asignado ("empleado"), un admin y
// quien asignó la tarea sin ser admin ("asignador").
export type LadoDeTarea = LadoChat | "asignador";

// Hay algo para leer: lo último lo escribió el OTRO lado y este lado no abrió
// la tarea después (abrirla en el mismo instante no cuenta como leerla, igual
// que en Consultas). Quien asignó y un admin escriben ambos como "admin", así
// que para el "asignador" lo ajeno es solo lo del asignado, con su propia marca.
export function tieneMensajeNuevo(tarea: ChatDeTarea, lado: LadoDeTarea): boolean {
  if (!tarea.ultimoMensajeEn) return false;
  const deLadoAjeno = tarea.ultimoMensajeDe === (lado === "empleado" ? "admin" : "asignado");
  if (!deLadoAjeno) return false;
  const visto =
    lado === "empleado" ? tarea.vistoPorAsignadoEn : lado === "admin" ? tarea.vistoPorAdminEn : (tarea.vistoPorAsignadorEn ?? null);
  if (!visto) return true;
  return Date.parse(tarea.ultimoMensajeEn) > Date.parse(visto);
}

// Cuándo abrió la tarea el otro lado de la persona asignada: lo más nuevo entre
// un admin y quien asignó (el "Visto" que ve la persona asignada). null = nadie.
export function vistoDelOtroLado(tarea: ChatDeTarea): string | null {
  const marcas = [tarea.vistoPorAdminEn, tarea.vistoPorAsignadorEn ?? null].filter((m): m is string => Boolean(m));
  if (marcas.length === 0) return null;
  return marcas.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a));
}

// De qué lado mira esta persona. null = no le corresponde (la base igual no
// le deja ver la tarea). Un admin que además la creó sigue siendo "admin":
// el aviso de quien asignó sigue prendido para ese lado.
export function ladoDeTarea(tarea: { asignadoId: string }, quien: { id: string; esAdmin: boolean }): LadoChat | null;
export function ladoDeTarea(
  tarea: { asignadoId: string; creadoPorId?: string | null },
  quien: { id: string; esAdmin: boolean; asignaTareas?: boolean },
): LadoDeTarea | null;
export function ladoDeTarea(
  tarea: { asignadoId: string; creadoPorId?: string | null },
  quien: { id: string; esAdmin: boolean; asignaTareas?: boolean },
): LadoDeTarea | null {
  if (tarea.asignadoId === quien.id) return "empleado";
  if (quien.esAdmin) return "admin";
  if (quien.asignaTareas && tarea.creadoPorId === quien.id) return "asignador";
  return null;
}

export type ConteoMensajesNuevos = {
  mias: number; // tareas mías (lado empleado) con mensaje nuevo
  admin: number; // tareas de otros (lado admin) con mensaje nuevo
  asignadas: number; // tareas que yo asigné (sin ser admin) con mensaje nuevo
};

// Cuántas tareas tienen mensajes nuevos para quien mira. Un empleado solo
// recibe las suyas; un admin, todas, y cada una cuenta del lado que le toca;
// quien asigna con el permiso suma, aparte, las que creó.
export function contarMensajesNuevos(
  tareas: (ChatDeTarea & { asignadoId: string; creadoPorId?: string | null })[],
  yoId: string,
  esAdmin: boolean,
  asignaTareas = false,
): ConteoMensajesNuevos {
  const conteo = { mias: 0, admin: 0, asignadas: 0 };
  for (const t of tareas) {
    const lado = ladoDeTarea(t, { id: yoId, esAdmin, asignaTareas });
    if (!lado || !tieneMensajeNuevo(t, lado)) continue;
    if (lado === "empleado") conteo.mias++;
    else if (lado === "admin") conteo.admin++;
    else conteo.asignadas++;
  }
  return conteo;
}

export type MensajeDeTarea = {
  id: number;
  autorId: string | null;
  autorNombre: string | null;
  deAdmin: boolean;
  texto: string;
  creadoEn: string;
  adjunto?: AdjuntoChat;
};

const SIN_NOMBRE_ADMIN = "Administración";
const SIN_NOMBRE_EMPLEADO = "Usuario eliminado";

// Los mensajes ya listos para el chat compartido, según de qué lado mira.
// Las burbujas del otro lado siempre llevan nombre; del lado propio, solo si
// las escribió otro admin (hay varios admins en un mismo lado).
export function mensajesTareaParaChat(mensajes: MensajeDeTarea[], lado: LadoChat, yoId: string): MensajeChat[] {
  return mensajes.map((m) => {
    const propio = m.deAdmin === (lado === "admin");
    const nombre = m.autorNombre || (m.deAdmin ? SIN_NOMBRE_ADMIN : SIN_NOMBRE_EMPLEADO);
    const conNombre = !propio || (lado === "admin" && m.autorId !== yoId);
    return {
      id: m.id,
      texto: m.texto,
      creadoEn: m.creadoEn,
      propio,
      autor: conNombre ? nombre : null,
      autorClave: m.autorId ?? (m.deAdmin ? "admin" : "empleado"),
      ...(m.adjunto ? { adjunto: m.adjunto } : {}),
    };
  });
}
