// Contenido de las notificaciones push de los formularios del médico. Sin
// nombre, diagnóstico ni medicación: solo que hay algo para ver, y el destino
// es una pantalla sin el id del afiliado a la vista. Función pura.

export type TipoAvisoFormulario = "nuevo" | "autorizado" | "rechazado";

export type ContenidoPushFormulario = {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  url: string;
};

// Pantallas a las que lleva el aviso (public/sw.js solo abre destinos conocidos).
export const DESTINO_PUSH_MEDICO = "/autorizaciones";
export const DESTINO_PUSH_AREA = "/coberturas/vencimientos";

const TITULO: Record<TipoAvisoFormulario, string> = {
  nuevo: "Hay un formulario para autorizar",
  autorizado: "Un formulario fue autorizado",
  rechazado: "Un formulario fue rechazado",
};

export function armarAvisoFormulario(tipo: TipoAvisoFormulario): ContenidoPushFormulario {
  return {
    title: TITULO[tipo],
    body: "Abrí el portal para verlo.",
    icon: "/app/icono-192.png",
    badge: "/app/icono-192.png",
    tag: `formulario-${tipo}`,
    url: tipo === "nuevo" ? DESTINO_PUSH_MEDICO : DESTINO_PUSH_AREA,
  };
}
