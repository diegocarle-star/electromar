import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClientNavegador } from "@/lib/supabase/navegador";
import type { TipoChat } from "@/lib/chat/tipos";
import { leerAvisoTimbre, type AvisoTimbre } from "@/lib/tareas/aviso";

// El "timbre" de la mensajería: Supabase Realtime se usa SOLO para avisar que
// hay algo nuevo ({tipo, id}, nunca el texto). Quien lo oye vuelve a pedir la
// pantalla al servidor con router.refresh(), y los datos siguen viniendo con
// RLS como siempre.
//
// Hay un solo canal por persona aunque lo escuchen varios componentes (el del
// layout, que mira todo, y el del chat abierto): dos canales con el mismo
// nombre se pisarían. Este módulo lleva la cuenta de quién escucha.
//
// Nada de lo que pasa acá escribe en la consola ni muestra textos: si Realtime
// no está o no conecta, el que escucha se entera por alEstado(false) y usa su
// respaldo.

export type Aviso = AvisoTimbre;
export type Oyente = {
  alAviso: (aviso: Aviso) => void;
  alEstado: (conectado: boolean) => void; // true cuando TODOS los canales están SUBSCRIBED
};

type Conexion = { oyentes: Set<Oyente>; conectado: boolean; cerrar: () => void };

const conexiones = new Map<string, Conexion>();

// Chats abiertos en esta pestaña (para que el aviso general no refresque dos veces).
const abiertos = new Map<string, number>();
const claveChat = (tipo: TipoChat, id: number) => `${tipo}:${id}`;

export function registrarChatAbierto(tipo: TipoChat, id: number): () => void {
  const clave = claveChat(tipo, id);
  abiertos.set(clave, (abiertos.get(clave) ?? 0) + 1);
  return () => {
    const quedan = (abiertos.get(clave) ?? 1) - 1;
    if (quedan <= 0) abiertos.delete(clave);
    else abiertos.set(clave, quedan);
  };
}

export const chatEstaAbierto = (aviso: Aviso) =>
  aviso.tipo !== "tarea_nueva" &&
  aviso.tipo !== "hora_extra_nueva" &&
  aviso.tipo !== "hora_extra_resuelta" &&
  aviso.tipo !== "inasistencia" &&
  aviso.tipo !== "aviso_directo" &&
  aviso.tipo !== "vacaciones" &&
  abiertos.has(claveChat(aviso.tipo, aviso.id));

// El payload viene de la base, pero se valida igual: es un borde.
const leerAviso = leerAvisoTimbre;

function conectar(usuarioId: string, esAdmin: boolean, canalExternoId?: number): Conexion {
  const conexion: Conexion = { oyentes: new Set(), conectado: false, cerrar: () => {} };
  let cerrada = false;
  const canales: RealtimeChannel[] = [];
  // Externos solo escuchan ext:<externo_id>. Internos escuchan u:<id> (y admins, "admins").
  const topics =
    canalExternoId !== undefined
      ? [`ext:${canalExternoId}`]
      : esAdmin
        ? [`u:${usuarioId}`, "admins"]
        : [`u:${usuarioId}`];
  const suscritos = new Set<string>();

  const avisarEstado = () => {
    const conectado = suscritos.size === topics.length;
    if (conectado === conexion.conectado) return;
    conexion.conectado = conectado;
    conexion.oyentes.forEach((o) => o.alEstado(conectado));
  };

  let supabase: ReturnType<typeof createClientNavegador>;
  try {
    supabase = createClientNavegador();
  } catch {
    return conexion; // sin variables de Supabase: queda desconectado y rige el respaldo
  }

  void (async () => {
    try {
      // El canal privado necesita el token de la sesión para pasar RLS.
      await supabase.realtime.setAuth();
    } catch {
      // Sin token no se puede suscribir; el respaldo de cada pantalla cubre.
    }
    if (cerrada) return;
    try {
      for (const topic of topics) {
        const canal = supabase
          .channel(topic, { config: { private: true } })
          .on("broadcast", { event: "nuevo" }, ({ payload }) => {
            const aviso = leerAviso(payload);
            if (aviso) conexion.oyentes.forEach((o) => o.alAviso(aviso));
          })
          .subscribe((estado) => {
            if (cerrada) return;
            if (estado === "SUBSCRIBED") suscritos.add(topic);
            else suscritos.delete(topic);
            avisarEstado();
          });
        canales.push(canal);
      }
    } catch {
      // Realtime no disponible: queda el respaldo.
    }
  })();

  conexion.cerrar = () => {
    cerrada = true;
    canales.forEach((canal) => void supabase.removeChannel(canal).catch(() => undefined));
  };
  return conexion;
}

// Empieza a escuchar. Devuelve la función que deja de hacerlo; cuando se va el
// último oyente, se cierran los canales.
export function suscribirTimbre(
  usuarioId: string,
  esAdmin: boolean,
  oyente: Oyente,
  canalExternoId?: number,
): () => void {
  // Una sola conexión por persona (nunca dos para el mismo usuario, aunque
  // la pidan con distinto esAdmin): si fuera por clave distinta, abriría dos
  // veces el mismo canal u:<id>. Los canales los define quien la crea; el
  // layout, que es el primero, pasa el valor real de esAdmin.
  const clave = canalExternoId !== undefined ? `ext:${canalExternoId}:${usuarioId}` : usuarioId;
  let conexion = conexiones.get(clave);
  if (!conexion) {
    conexion = conectar(usuarioId, esAdmin, canalExternoId);
    conexiones.set(clave, conexion);
  }
  conexion.oyentes.add(oyente);
  oyente.alEstado(conexion.conectado);

  const propia = conexion;
  return () => {
    propia.oyentes.delete(oyente);
    if (propia.oyentes.size > 0) return;
    propia.cerrar();
    if (conexiones.get(clave) === propia) conexiones.delete(clave);
  };
}
