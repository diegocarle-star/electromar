// Textos de cerrar los importadores (voseo). Sin "server-only": los usan los
// componentes del navegador y las pruebas. Los códigos son los de la base
// (cob_cerrar_importacion y los dos importadores); ninguno está contenido en otro
// ni en los de ERRORES_COBERTURAS, ERRORES_IMPORTACION o ERRORES_IMPORTAR_PEDIDOS.
export const ERRORES_CIERRE: Record<string, string> = {
  importacion_cerrada: "La importación está cerrada: ya no se pueden subir planillas. Recargá la página.",
  importacion_ya_cerrada: "Esta importación ya estaba cerrada. Recargá la página.",
  importacion_desconocida: "No se pudo cerrar la importación. Recargá la página y probá de nuevo.",
};

export const NOMBRE_IMPORTACION = { pedidos: "de pedidos", padron: "del padrón" } as const;

export const TEXTOS_CIERRE = {
  cerrar: "Cerrar la importación",
  titulo: "Cerrar la importación",
  advertencia: {
    pedidos:
      "Desde ahora los pedidos se cargan solo en el sistema. Ya no se va a poder subir ninguna planilla de pedidos y esto no se puede deshacer desde acá: para volver a abrirla hay que pedírselo a Sistemas.",
    padron:
      "Desde ahora el padrón se carga y se corrige solo en el sistema. Ya no se va a poder subir ninguna planilla del padrón y esto no se puede deshacer desde acá: para volver a abrirla hay que pedírselo a Sistemas.",
  },
  confirmar: "Sí, cerrar la importación",
  volver: "No, volver",
  cerrando: "Cerrando…",
  ayuda: "Cerralo solo cuando ya hayas hecho la carga final.",
  cerradaTitulo: {
    pedidos: "La importación de pedidos está cerrada",
    padron: "La importación del padrón está cerrada",
  },
  cerradaPor: (nombre: string, fecha: string) => (fecha ? `La cerró ${nombre} el ${fecha}.` : `La cerró ${nombre}.`),
  cerradaDetalle: {
    pedidos: "Los pedidos se cargan solo en el sistema.",
    padron: "El padrón se carga y se corrige solo en el sistema.",
  },
  enlace: { pedidos: "Ir a la bandeja de pedidos", padron: "Ir al padrón" },
} as const;

export function textoDeErrorCierre(mensaje: string): string | null {
  const codigo = Object.keys(ERRORES_CIERRE).find((c) => mensaje.includes(c));
  return codigo ? ERRORES_CIERRE[codigo] : null;
}
